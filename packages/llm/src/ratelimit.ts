import type { BaseMessage } from '@langchain/core/messages';
import { createClient } from 'redis';
import { QuotaExhaustedError, TokenBudgetError, errorMessage } from './errors.js';
import type { Logger } from './logger.js';

/**
 * Client-side rate limiting and quota accounting (ADR 0001, point 7).
 *
 * - Requests/min and tokens/min: sliding 60 s window per limiter key, in process memory. The
 *   limiter waits rather than getting refused by the provider.
 * - Requests/day: a counter per provider (or per model) and per UTC day, shared through Redis
 *   between the API, the worker and the scripts; in-memory fallback if Redis is unreachable.
 *   When the daily limit is reached the limiter throws QuotaExhaustedError and the chain moves
 *   to the next model.
 * - Remaining quota reported by response headers (Groq, Mistral) is kept in a snapshot registry.
 */

export interface Clock {
  now(): number;
  sleep(ms: number, signal?: AbortSignal): Promise<void>;
}

export const systemClock: Clock = {
  now: () => Date.now(),
  sleep: (ms, signal) =>
    new Promise<void>((resolve, reject) => {
      if (signal?.aborted) {
        reject(signal.reason);
        return;
      }
      const timer = setTimeout(() => {
        signal?.removeEventListener('abort', onAbort);
        resolve();
      }, ms);
      const onAbort = (): void => {
        clearTimeout(timer);
        reject(signal?.reason);
      };
      signal?.addEventListener('abort', onAbort, { once: true });
    }),
};

export interface RateLimits {
  /** Requests per minute. */
  rpm?: number;
  /** Requests per UTC day. */
  rpd?: number;
  /** Tokens per minute (prompt estimate). */
  tpm?: number;
}

// ---------------------------------------------------------------------------------------------
// Token estimation
// ---------------------------------------------------------------------------------------------

/**
 * Token estimate without a tokenizer: about 4 characters per token for English/French text,
 * plus a 25 % safety margin (accents, code, JSON and non-Latin scripts tokenize worse). It only
 * has to be good enough to keep prompts under a provider budget, never to bill.
 */
export function estimateTokens(text: string): number {
  return Math.ceil((text.length / 4) * 1.25);
}

/** Fixed cost counted for an image block (providers bill images by tiles; this is an upper bound). */
const IMAGE_TOKENS = 1_000;
/** Per-message overhead (role markers, separators). */
const MESSAGE_OVERHEAD_TOKENS = 4;

function contentTokens(content: unknown): number {
  if (typeof content === 'string') return estimateTokens(content);
  if (!Array.isArray(content)) return 0;
  let total = 0;
  for (const block of content) {
    if (typeof block === 'string') {
      total += estimateTokens(block);
    } else if (block !== null && typeof block === 'object') {
      const type = 'type' in block ? block.type : undefined;
      if (type === 'text' && 'text' in block && typeof block.text === 'string') {
        total += estimateTokens(block.text);
      } else if (type === 'image_url' || type === 'image' || type === 'file') {
        total += IMAGE_TOKENS;
      } else {
        total += estimateTokens(JSON.stringify(block));
      }
    }
  }
  return total;
}

/** Estimated prompt size of a chat request: messages, tool calls and bound tool definitions. */
export function estimatePromptTokens(messages: readonly BaseMessage[], tools?: unknown): number {
  let total = 0;
  for (const message of messages) {
    total += MESSAGE_OVERHEAD_TOKENS + contentTokens(message.content);
    if ('tool_calls' in message && Array.isArray(message.tool_calls)) {
      total += estimateTokens(JSON.stringify(message.tool_calls));
    }
  }
  if (tools !== undefined) total += estimateTokens(JSON.stringify(tools));
  return total;
}

// ---------------------------------------------------------------------------------------------
// Daily quota counters
// ---------------------------------------------------------------------------------------------

export function utcDay(epochMs: number): string {
  return new Date(epochMs).toISOString().slice(0, 10);
}

export type QuotaBackend = 'redis' | 'memory';

export interface QuotaStore {
  readonly backend: QuotaBackend;
  /** Increments the counter of `key` for `day` and returns the new value. */
  increment(key: string, day: string): Promise<number>;
  get(key: string, day: string): Promise<number>;
  close(): Promise<void>;
}

export class MemoryQuotaStore implements QuotaStore {
  readonly backend = 'memory';
  private readonly counters = new Map<string, number>();

  increment(key: string, day: string): Promise<number> {
    const id = `${key}:${day}`;
    const value = (this.counters.get(id) ?? 0) + 1;
    this.counters.set(id, value);
    return Promise.resolve(value);
  }

  get(key: string, day: string): Promise<number> {
    return Promise.resolve(this.counters.get(`${key}:${day}`) ?? 0);
  }

  close(): Promise<void> {
    return Promise.resolve();
  }
}

/** The subset of Redis used by the quota counter (lets tests inject a failing connection). */
export interface RedisCounter {
  incrementWithTtl(key: string, ttlSeconds: number): Promise<number>;
  get(key: string): Promise<number>;
  close(): Promise<void>;
}

export type RedisConnector = (url: string) => Promise<RedisCounter>;

const REDIS_KEY_PREFIX = 'hotelia:llm:quota';
/** Counters live two days so that a counter read just after midnight UTC still exists. */
const COUNTER_TTL_SECONDS = 2 * 24 * 3600;

export const connectRedis: RedisConnector = async (url) => {
  const client = createClient({
    url,
    socket: { connectTimeout: 1_000, reconnectStrategy: false },
  });
  // Errors surface as rejected commands; this listener only prevents an unhandled 'error' event.
  client.on('error', () => undefined);
  await client.connect();
  // Do NOT unref() the socket: an unref'd socket lets a script exit in the middle of a pending
  // command (e.g. the first `incr`). Processes close the counter through LlmClient.close().
  return {
    incrementWithTtl: async (key, ttlSeconds) => {
      const value = await client.incr(key);
      await client.expire(key, ttlSeconds);
      return value;
    },
    get: async (key) => Number((await client.get(key)) ?? 0),
    close: async () => {
      if (client.isOpen) await client.close();
    },
  };
};

/**
 * Redis-backed counter that falls back to memory, once and for the process lifetime, as soon as
 * Redis is unreachable or a command fails. Never throws.
 */
export class FallbackQuotaStore implements QuotaStore {
  private readonly memory = new MemoryQuotaStore();
  private redis: Promise<RedisCounter | undefined> | undefined;
  private failed = false;

  constructor(
    private readonly redisUrl: string | undefined,
    private readonly logger: Logger,
    private readonly connect: RedisConnector = connectRedis,
  ) {
    if (redisUrl === undefined) this.failed = true;
  }

  get backend(): QuotaBackend {
    return this.failed ? 'memory' : 'redis';
  }

  private fail(error: unknown): void {
    if (this.failed) return;
    this.failed = true;
    this.logger.warn(
      `Redis unavailable for the quota counter (${errorMessage(error)}): using an in-memory counter for this process`,
    );
  }

  private client(): Promise<RedisCounter | undefined> {
    if (this.failed || this.redisUrl === undefined) return Promise.resolve(undefined);
    this.redis ??= this.connect(this.redisUrl).catch((error: unknown) => {
      this.fail(error);
      return undefined;
    });
    return this.redis;
  }

  /** Resolves the backend now (useful before displaying it). */
  async ready(): Promise<QuotaBackend> {
    await this.client();
    return this.backend;
  }

  async increment(key: string, day: string): Promise<number> {
    const redis = await this.client();
    if (redis !== undefined && !this.failed) {
      try {
        return await redis.incrementWithTtl(
          `${REDIS_KEY_PREFIX}:${key}:${day}`,
          COUNTER_TTL_SECONDS,
        );
      } catch (error) {
        this.fail(error);
      }
    }
    return this.memory.increment(key, day);
  }

  async get(key: string, day: string): Promise<number> {
    const redis = await this.client();
    if (redis !== undefined && !this.failed) {
      try {
        return await redis.get(`${REDIS_KEY_PREFIX}:${key}:${day}`);
      } catch (error) {
        this.fail(error);
      }
    }
    return this.memory.get(key, day);
  }

  async close(): Promise<void> {
    const redis = this.redis === undefined ? undefined : await this.redis;
    this.redis = undefined;
    await redis?.close().catch(() => undefined);
  }
}

// ---------------------------------------------------------------------------------------------
// Rate limiter
// ---------------------------------------------------------------------------------------------

export interface LimitScope {
  /** Limiter key: "provider" or "provider:model" depending on how the provider counts quotas. */
  key: string;
  limits: RateLimits;
}

interface WindowEntry {
  at: number;
  tokens: number;
}

const MINUTE_MS = 60_000;

export interface Usage {
  requestsLastMinute: number;
  tokensLastMinute: number;
  requestsToday: number;
}

export class RateLimiter {
  private readonly windows = new Map<string, WindowEntry[]>();
  private readonly exhausted = new Map<string, string>();

  constructor(
    private readonly clock: Clock,
    readonly store: QuotaStore,
  ) {}

  private window(key: string, now: number): WindowEntry[] {
    const entries = (this.windows.get(key) ?? []).filter((e) => e.at > now - MINUTE_MS);
    this.windows.set(key, entries);
    return entries;
  }

  /**
   * Waits until a request of `tokens` estimated prompt tokens fits the per-minute limits, then
   * counts it. Throws TokenBudgetError if it can never fit, QuotaExhaustedError if the daily
   * quota is used up.
   */
  async acquire(scope: LimitScope, tokens: number, signal?: AbortSignal): Promise<void> {
    const { rpm, rpd, tpm } = scope.limits;
    if (rpm === 0 || rpd === 0) {
      throw new QuotaExhaustedError(
        `${scope.key}: the provider allows 0 requests (${rpm === 0 ? 'per minute' : 'per day'}) for this model on this account`,
      );
    }
    if (tpm !== undefined && tokens > tpm) {
      throw new TokenBudgetError(
        `${scope.key}: prompt estimate ${tokens} tokens exceeds the ${tpm} tokens/min limit`,
      );
    }
    const day = utcDay(this.clock.now());
    if (this.exhausted.get(scope.key) === day) {
      throw new QuotaExhaustedError(
        `${scope.key}: the provider reported its daily quota as used up (${day} UTC)`,
      );
    }
    if (rpd !== undefined) {
      const used = await this.store.get(scope.key, day);
      if (used >= rpd) {
        throw new QuotaExhaustedError(
          `${scope.key}: daily quota used up (${used}/${rpd} requests on ${day} UTC)`,
        );
      }
    }
    for (;;) {
      signal?.throwIfAborted();
      const now = this.clock.now();
      const entries = this.window(scope.key, now);
      const wait = waitTime(entries, now, tokens, rpm, tpm);
      if (wait === 0) {
        entries.push({ at: now, tokens });
        break;
      }
      await this.clock.sleep(wait, signal);
    }
    await this.store.increment(scope.key, day);
  }

  /**
   * Called when the provider refuses with a long Retry-After (daily quota used up on its side,
   * possibly by another app sharing the key): the model is skipped until the next UTC day
   * instead of spending more requests.
   */
  markExhausted(key: string): void {
    this.exhausted.set(key, utcDay(this.clock.now()));
  }

  async usage(scope: LimitScope): Promise<Usage> {
    const now = this.clock.now();
    const entries = this.window(scope.key, now);
    return {
      requestsLastMinute: entries.length,
      tokensLastMinute: entries.reduce((sum, e) => sum + e.tokens, 0),
      requestsToday: await this.store.get(scope.key, utcDay(now)),
    };
  }
}

/** Milliseconds to wait before the request fits the window (0 = go now). */
function waitTime(
  entries: readonly WindowEntry[],
  now: number,
  tokens: number,
  rpm: number | undefined,
  tpm: number | undefined,
): number {
  let wait = 0;
  if (rpm !== undefined && entries.length >= rpm) {
    // The request fits once the (length - rpm + 1) oldest entries have left the window.
    const entry = entries[entries.length - rpm];
    if (entry !== undefined) wait = Math.max(wait, entry.at + MINUTE_MS - now);
  }
  if (tpm !== undefined) {
    let used = entries.reduce((sum, e) => sum + e.tokens, 0);
    for (const entry of entries) {
      if (used + tokens <= tpm) break;
      used -= entry.tokens;
      wait = Math.max(wait, entry.at + MINUTE_MS - now);
    }
  }
  return wait > 0 ? Math.max(1, Math.ceil(wait)) : 0;
}

// ---------------------------------------------------------------------------------------------
// Remaining quota reported by response headers
// ---------------------------------------------------------------------------------------------

export interface HeadersLike {
  get(name: string): string | null;
}

export interface QuotaEntry {
  /** What the number counts, e.g. "requests/day" or "tokens/min". */
  label: string;
  remaining: number;
  limit?: number;
  /** Set when known: lets the limiter tighten its limits to what the provider reports. */
  unit?: 'requests' | 'tokens';
  window?: 'minute' | 'day' | 'month';
}

export interface QuotaSnapshot {
  at: number;
  entries: QuotaEntry[];
}

/** Last quota read from response headers, per provider:model. */
export class HeaderQuotaRegistry {
  private readonly snapshots = new Map<string, QuotaSnapshot>();

  record(spec: string, entries: QuotaEntry[], at: number = Date.now()): void {
    if (entries.length > 0) this.snapshots.set(spec, { at, entries });
  }

  get(spec: string): QuotaSnapshot | undefined {
    return this.snapshots.get(spec);
  }
}

export function headerNumber(headers: HeadersLike, name: string): number | undefined {
  const raw = headers.get(name);
  if (raw === null) return undefined;
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
}

/**
 * Tightens configured limits with the limits a provider reported in its headers (e.g. Mistral
 * `x-ratelimit-limit-req-minute`): never looser than the configuration, a reported 0 included.
 */
export function mergeReportedLimits(
  limits: RateLimits,
  snapshot: QuotaSnapshot | undefined,
): RateLimits {
  if (snapshot === undefined) return limits;
  const merged: RateLimits = { ...limits };
  const tighten = (key: keyof RateLimits, value: number): void => {
    const current = merged[key];
    merged[key] = current === undefined ? value : Math.min(current, value);
  };
  for (const entry of snapshot.entries) {
    if (entry.limit === undefined) continue;
    if (entry.unit === 'requests' && entry.window === 'minute') tighten('rpm', entry.limit);
    if (entry.unit === 'requests' && entry.window === 'day') tighten('rpd', entry.limit);
    if (entry.unit === 'tokens' && entry.window === 'minute') tighten('tpm', entry.limit);
  }
  return merged;
}
