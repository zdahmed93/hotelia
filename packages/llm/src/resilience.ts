import {
  AllModelsFailedError,
  LlmConfigError,
  QuotaExhaustedError,
  ReplayMissError,
  TokenBudgetError,
  errorMessage,
  type AttemptFailure,
} from './errors.js';
import type { Logger } from './logger.js';

/**
 * Resilience (ADR 0001, point 7): retry with exponential backoff and jitter on 429/5xx and
 * network errors (honouring Retry-After), then the next model of the role's fallback chain.
 */

export type ErrorKind =
  | 'rate_limit'
  | 'server'
  | 'network'
  | 'timeout'
  | 'abort'
  | 'quota'
  | 'budget'
  | 'replay'
  | 'config'
  | 'client'
  | 'unknown';

export interface ErrorInfo {
  kind: ErrorKind;
  status?: number;
  retryAfterMs?: number;
  /** Worth retrying on the same model. */
  retryable: boolean;
  /** Worth trying the next model of the chain. */
  fallback: boolean;
}

/** A Retry-After at least this long means the quota is gone for the day, not for a minute. */
export const LONG_RETRY_AFTER_MS = 10 * 60_000;

export function isLongRateLimit(error: unknown): boolean {
  const info = classifyError(error);
  return info.kind === 'rate_limit' && (info.retryAfterMs ?? 0) >= LONG_RETRY_AFTER_MS;
}

export class TimeoutError extends Error {
  override readonly name = 'TimeoutError';
}

function field(value: unknown, key: string): unknown {
  if (value === null || (typeof value !== 'object' && typeof value !== 'function'))
    return undefined;
  return (value as Record<string, unknown>)[key];
}

function statusOf(error: unknown): number | undefined {
  for (const candidate of [
    field(error, 'status'),
    field(error, 'statusCode'),
    field(field(error, 'response'), 'status'),
    field(field(error, 'rawResponse'), 'status'),
    field(field(error, 'cause'), 'status'),
  ]) {
    if (typeof candidate === 'number' && candidate >= 100 && candidate < 600) return candidate;
  }
  return undefined;
}

function headerOf(error: unknown, name: string): string | undefined {
  for (const headers of [
    field(error, 'headers'),
    field(field(error, 'response'), 'headers'),
    field(field(error, 'rawResponse'), 'headers'),
  ]) {
    if (headers instanceof Headers) {
      const value = headers.get(name);
      if (value !== null) return value;
    } else if (headers !== null && typeof headers === 'object') {
      const value = (headers as Record<string, unknown>)[name];
      if (typeof value === 'string') return value;
    }
  }
  return undefined;
}

/** Retry delay from Retry-After / retry-after-ms headers or Google's RetryInfo, in ms. */
export function retryAfterMs(error: unknown, now: number = Date.now()): number | undefined {
  const ms = headerOf(error, 'retry-after-ms');
  if (ms !== undefined && Number.isFinite(Number(ms))) return Number(ms);
  const header = headerOf(error, 'retry-after');
  if (header !== undefined) {
    const seconds = Number(header);
    if (Number.isFinite(seconds)) return seconds * 1000;
    const date = Date.parse(header);
    if (Number.isFinite(date)) return Math.max(0, date - now);
  }
  // Google AI Studio: errorDetails[].retryDelay ("13s") or "Please retry in 13.5s" in the message.
  const details = field(error, 'errorDetails');
  if (Array.isArray(details)) {
    for (const detail of details) {
      const delay = field(detail, 'retryDelay');
      if (typeof delay === 'string' && /^\d+(\.\d+)?s$/.test(delay))
        return parseFloat(delay) * 1000;
    }
  }
  const match = /retry in (\d+(?:\.\d+)?)\s*s/i.exec(errorMessage(error));
  if (match?.[1] !== undefined) return parseFloat(match[1]) * 1000;
  return undefined;
}

const NETWORK_CODES = new Set([
  'ECONNRESET',
  'ECONNREFUSED',
  'ETIMEDOUT',
  'EAI_AGAIN',
  'ENOTFOUND',
  'EPIPE',
  'UND_ERR_SOCKET',
  'UND_ERR_CONNECT_TIMEOUT',
]);

export function classifyError(error: unknown): ErrorInfo {
  if (error instanceof ReplayMissError)
    return { kind: 'replay', retryable: false, fallback: false };
  if (error instanceof LlmConfigError) return { kind: 'config', retryable: false, fallback: true };
  if (error instanceof QuotaExhaustedError)
    return { kind: 'quota', retryable: false, fallback: true };
  if (error instanceof TokenBudgetError)
    return { kind: 'budget', retryable: false, fallback: true };
  if (error instanceof TimeoutError) return { kind: 'timeout', retryable: false, fallback: true };
  const name = field(error, 'name');
  if (name === 'AbortError') return { kind: 'abort', retryable: false, fallback: false };

  const status = statusOf(error);
  const message = errorMessage(error);
  const after = retryAfterMs(error);
  const withAfter = after === undefined ? {} : { retryAfterMs: after };
  if (
    status === 429 ||
    field(error, 'lc_error_code') === 'MODEL_RATE_LIMIT' ||
    (status === undefined && /\b429\b|too many requests|rate.?limit/i.test(message))
  ) {
    return { kind: 'rate_limit', status: 429, retryable: true, fallback: true, ...withAfter };
  }
  if (status !== undefined && status >= 500) {
    return { kind: 'server', status, retryable: true, fallback: true, ...withAfter };
  }
  if (status !== undefined) return { kind: 'client', status, retryable: false, fallback: true };

  const code = field(error, 'code') ?? field(field(error, 'cause'), 'code');
  if (
    (typeof code === 'string' && NETWORK_CODES.has(code)) ||
    name === 'APIConnectionError' ||
    /fetch failed|socket hang up|network/i.test(message)
  ) {
    return { kind: 'network', retryable: true, fallback: true };
  }
  return { kind: 'unknown', retryable: false, fallback: true };
}

export interface RetryOptions {
  maxRetries: number;
  sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
  /** Random source in [0, 1) for jitter; injectable for deterministic tests. */
  random?: () => number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  /** A Retry-After longer than this means "come back later": fall back instead of waiting. */
  maxRetryAfterMs?: number;
  signal?: AbortSignal;
  onRetry?: (info: { attempt: number; delayMs: number; error: unknown }) => void;
}

/** Exponential backoff with "equal jitter": half fixed, half random. */
export function backoffDelay(
  attempt: number,
  baseDelayMs: number,
  maxDelayMs: number,
  random: () => number,
): number {
  const exponential = Math.min(maxDelayMs, baseDelayMs * 2 ** attempt);
  return Math.round(exponential / 2 + (exponential / 2) * random());
}

export async function withRetry<T>(fn: () => Promise<T>, options: RetryOptions): Promise<T> {
  const {
    maxRetries,
    sleep,
    random = Math.random,
    baseDelayMs = 1_000,
    maxDelayMs = 20_000,
    maxRetryAfterMs = 30_000,
    signal,
    onRetry,
  } = options;
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      const info = classifyError(error);
      if (!info.retryable || attempt >= maxRetries) throw error;
      if (info.retryAfterMs !== undefined && info.retryAfterMs > maxRetryAfterMs) throw error;
      const delayMs =
        info.retryAfterMs !== undefined
          ? Math.ceil(info.retryAfterMs)
          : backoffDelay(attempt, baseDelayMs, maxDelayMs, random);
      onRetry?.({ attempt: attempt + 1, delayMs, error });
      await sleep(delayMs, signal);
    }
  }
}

export interface FallbackEvent {
  role: string;
  from: string;
  to: string;
  error: unknown;
}

export interface ChainOptions {
  role: string;
  logger: Logger;
  onFallback?: (event: FallbackEvent) => void;
}

export interface ChainResult<C, T> {
  value: T;
  candidate: C;
  /** Index in the chain (0 = primary): > 0 means a fallback answered. */
  index: number;
  failures: AttemptFailure[];
}

/**
 * Tries each candidate in order. Errors that are not worth a fallback (user abort, replay miss)
 * are rethrown at once; every other failure is logged and the next candidate is tried.
 */
export async function runChain<C extends { spec: string }, T>(
  candidates: readonly C[],
  attempt: (candidate: C, index: number) => Promise<T>,
  options: ChainOptions,
): Promise<ChainResult<C, T>> {
  const failures: AttemptFailure[] = [];
  for (const [index, candidate] of candidates.entries()) {
    try {
      const value = await attempt(candidate, index);
      return { value, candidate, index, failures };
    } catch (error) {
      const info = classifyError(error);
      if (!info.fallback) throw error;
      failures.push({ spec: candidate.spec, error });
      const next = candidates[index + 1];
      if (next !== undefined) {
        const verb = info.kind === 'budget' || info.kind === 'quota' ? 'skipped' : 'failed';
        options.logger.warn(
          `role ${options.role}: ${candidate.spec} ${verb} (${info.kind}: ${errorMessage(error)}), falling back to ${next.spec}`,
        );
        options.onFallback?.({ role: options.role, from: candidate.spec, to: next.spec, error });
      }
    }
  }
  throw new AllModelsFailedError(options.role, failures);
}

/** Abort signal combining the caller's signal and a timeout that raises TimeoutError. */
export function timeoutSignal(
  timeoutMs: number,
  signal?: AbortSignal,
): { signal: AbortSignal; timedOut: () => boolean; clear: () => void } {
  const controller = new AbortController();
  let fired = false;
  const timer = setTimeout(() => {
    fired = true;
    controller.abort(new TimeoutError(`timed out after ${timeoutMs} ms`));
  }, timeoutMs);
  const combined =
    signal === undefined ? controller.signal : AbortSignal.any([signal, controller.signal]);
  return { signal: combined, timedOut: () => fired, clear: () => clearTimeout(timer) };
}

/**
 * Rejects as soon as `signal` aborts, even if `promise` ignores the signal (some SDKs do): the
 * timeout and user aborts are enforced here rather than trusted to each integration.
 */
export function raceAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(signal.reason as Error);
  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => reject(signal.reason as Error);
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener('abort', onAbort);
        reject(error as Error);
      },
    );
  });
}
