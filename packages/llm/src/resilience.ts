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
import type { RateLimits } from './ratelimit.js';

/**
 * Resilience (ADR 0001, point 7): retry with exponential backoff and jitter on 429/5xx and
 * network errors (honouring Retry-After), then the next model of the role's fallback chain.
 * Exception: models with a scarce daily quota never retry transient (non-429) errors.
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
  /** The provider reported a per-day quota as used up (rate_limit only). */
  daily?: boolean;
  /** Worth retrying on the same model. */
  retryable: boolean;
  /** Worth trying the next model of the chain. */
  fallback: boolean;
}

/** A Retry-After at least this long means the quota is gone for the day, not for a minute. */
export const LONG_RETRY_AFTER_MS = 10 * 60_000;

/** A per-day quota violation, or a Retry-After long enough to mean the same. */
export function isLongRateLimit(error: unknown): boolean {
  const info = classifyError(error);
  return (
    info.kind === 'rate_limit' &&
    (info.daily === true || (info.retryAfterMs ?? 0) >= LONG_RETRY_AFTER_MS)
  );
}

/**
 * A daily quota at or below this many requests is "scarce": Google counts failed requests
 * ("high demand" 503s included) against it — measured on gemini-3.8-flash, 20 requests/day —
 * so retrying a 5xx or a network error there burns the day's quota for nothing. Such a model
 * goes straight to the next model of the chain (or fails the role if there is none). 429s keep
 * their own rule: per-minute ones are retried after Retry-After, per-day ones never.
 */
export const SCARCE_DAILY_QUOTA = 100;

/**
 * Why transient errors must not be retried on a model with these limits (the limiter's limits:
 * provider defaults tightened by response headers), or undefined if retrying is fine.
 */
export function scarceDailyQuotaReason(limits: RateLimits): string | undefined {
  const { rpd } = limits;
  if (rpd === undefined || rpd > SCARCE_DAILY_QUOTA) return undefined;
  return `daily quota of ${rpd} requests/day ≤ ${SCARCE_DAILY_QUOTA}: failed requests count against it`;
}

/** Langfuse tag of the `retry.skipped` event emitted when scarceDailyQuotaReason applies. */
export const RETRY_SKIPPED_TAG = 'retry:skipped-scarce-quota';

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

/** Google RPC error details (`errorDetails` of @google/generative-ai errors), on the error or its cause. */
function googleDetails(error: unknown): unknown[] {
  for (const candidate of [error, field(error, 'cause')]) {
    const details = field(candidate, 'errorDetails');
    if (Array.isArray(details)) return details;
  }
  return [];
}

const DURATION_UNITS_MS: Readonly<Record<string, number>> = {
  h: 3_600_000,
  m: 60_000,
  s: 1_000,
  ms: 1,
};

/** "51457s", "14h17m37.4s", "2m5s", "850ms" → milliseconds; undefined if not a duration. */
export function parseDurationMs(text: string): number | undefined {
  const trimmed = text.trim();
  if (!/^(\d+(?:\.\d+)?(?:ms|h|m|s))+$/.test(trimmed)) return undefined;
  let total = 0;
  for (const [, value, unit] of trimmed.matchAll(/(\d+(?:\.\d+)?)(ms|h|m|s)/g)) {
    total += parseFloat(value ?? '0') * (DURATION_UNITS_MS[unit ?? ''] ?? 0);
  }
  return Math.round(total * 1000) / 1000;
}

/**
 * Retry delay in ms from, in order: Retry-After / retry-after-ms headers; Google's RetryInfo
 * (`errorDetails[].retryDelay`, or the same JSON that the SDK appends to the message when the
 * details were lost on the way); "Please retry in 14h17m37.4s" in the message.
 */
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
  for (const detail of googleDetails(error)) {
    const delay = field(detail, 'retryDelay');
    const parsed = typeof delay === 'string' ? parseDurationMs(delay) : undefined;
    if (parsed !== undefined) return parsed;
  }
  const message = errorMessage(error);
  const json = /"retryDelay"\s*:\s*"([^"]+)"/.exec(message)?.[1];
  const fromJson = json === undefined ? undefined : parseDurationMs(json);
  if (fromJson !== undefined) return fromJson;
  const text = /retry in\s+((?:\d+(?:\.\d+)?(?:ms|h|m|s))+)/i.exec(message)?.[1];
  return text === undefined ? undefined : parseDurationMs(text);
}

/**
 * The provider says a per-day quota is used up (Google QuotaFailure with a `...PerDay...`
 * quotaId, in the error details or in the JSON appended to the message). Retrying only burns
 * more of a scarce quota: the model is skipped until the next UTC day.
 */
export function isDailyQuotaViolation(error: unknown): boolean {
  for (const detail of googleDetails(error)) {
    const violations = field(detail, 'violations');
    if (!Array.isArray(violations)) continue;
    for (const violation of violations) {
      const quotaId = field(violation, 'quotaId');
      if (typeof quotaId === 'string' && /PerDay/.test(quotaId)) return true;
    }
  }
  return /"quotaId"\s*:\s*"[^"]*PerDay[^"]*"/.test(errorMessage(error));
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
    const daily = isDailyQuotaViolation(error);
    const long = daily || (after ?? 0) >= LONG_RETRY_AFTER_MS;
    return {
      kind: 'rate_limit',
      status: 429,
      // A used-up daily quota (or a very long Retry-After) is never retried: each retry would
      // spend a request of a scarce quota. The chain moves to the next model at once.
      retryable: !long,
      fallback: true,
      ...withAfter,
      ...(daily ? { daily } : {}),
    };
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

/** "server 503: first line of the message…" — short enough for a retry log line. */
export function describeError(error: unknown, maxLength = 140): string {
  const info = classifyError(error);
  const head = `${info.kind}${info.status === undefined ? '' : ` ${info.status}`}: `;
  const text = errorMessage(error).replace(/\s+/g, ' ').trim();
  const room = Math.max(0, maxLength - head.length);
  return head + (text.length > room ? `${text.slice(0, Math.max(0, room - 1))}…` : text);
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
  /**
   * Asked when a transient non-429 error (5xx, network) would be retried: a returned reason
   * means "do not retry" (e.g. scarceDailyQuotaReason); the error is rethrown at once.
   */
  noTransientRetry?: () => string | undefined;
  /** Called when a retryable error is rethrown because of `noTransientRetry`. */
  onNoRetry?: (info: { attempt: number; error: unknown; reason: string }) => void;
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
    noTransientRetry,
    onNoRetry,
  } = options;
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      const info = classifyError(error);
      if (!info.retryable || attempt >= maxRetries) throw error;
      if (info.kind !== 'rate_limit') {
        const reason = noTransientRetry?.();
        if (reason !== undefined) {
          onNoRetry?.({ attempt: attempt + 1, error, reason });
          throw error;
        }
      }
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
