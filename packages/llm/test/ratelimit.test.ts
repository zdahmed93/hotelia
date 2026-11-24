import { HumanMessage } from '@langchain/core/messages';
import { describe, expect, it } from 'vitest';
import { QuotaExhaustedError, TokenBudgetError } from '../src/errors.js';
import {
  FallbackQuotaStore,
  MemoryQuotaStore,
  RateLimiter,
  estimatePromptTokens,
  estimateTokens,
  mergeReportedLimits,
  type RedisCounter,
} from '../src/ratelimit.js';
import { FakeClock, MemoryLogger } from './helpers.js';

describe('estimateTokens', () => {
  it('uses ~4 chars per token with a 25 % margin', () => {
    expect(estimateTokens('a'.repeat(400))).toBe(125);
  });

  it('counts messages and tool definitions', () => {
    const small = estimatePromptTokens([new HumanMessage('hello')]);
    const withTools = estimatePromptTokens(
      [new HumanMessage('hello')],
      [{ name: 'x'.repeat(100) }],
    );
    expect(withTools).toBeGreaterThan(small);
  });
});

describe('RateLimiter', () => {
  it('waits for the window when requests/min is reached (fake clock)', async () => {
    const clock = new FakeClock();
    const limiter = new RateLimiter(clock, new MemoryQuotaStore());
    const scope = { key: 'google:gemini', limits: { rpm: 2 } };
    await limiter.acquire(scope, 10);
    await limiter.acquire(scope, 10);
    expect(clock.sleeps).toEqual([]);
    await limiter.acquire(scope, 10);
    expect(clock.sleeps).toEqual([60_000]);
  });

  it('waits when tokens/min would be exceeded', async () => {
    const clock = new FakeClock();
    const limiter = new RateLimiter(clock, new MemoryQuotaStore());
    const scope = { key: 'groq:gpt', limits: { tpm: 8_000 } };
    await limiter.acquire(scope, 5_000);
    clock.current += 10_000;
    await limiter.acquire(scope, 5_000);
    expect(clock.sleeps).toEqual([50_000]);
  });

  it('refuses a prompt larger than tokens/min', async () => {
    const limiter = new RateLimiter(new FakeClock(), new MemoryQuotaStore());
    await expect(
      limiter.acquire({ key: 'groq', limits: { tpm: 100 } }, 101),
    ).rejects.toBeInstanceOf(TokenBudgetError);
  });

  it('throws QuotaExhaustedError once the daily quota is used up', async () => {
    const clock = new FakeClock();
    const limiter = new RateLimiter(clock, new MemoryQuotaStore());
    const scope = { key: 'openrouter', limits: { rpd: 2 } };
    await limiter.acquire(scope, 1);
    await limiter.acquire(scope, 1);
    await expect(limiter.acquire(scope, 1)).rejects.toBeInstanceOf(QuotaExhaustedError);
    expect((await limiter.usage(scope)).requestsToday).toBe(2);
    // A new UTC day resets the counter.
    clock.current += 24 * 3600_000;
    await expect(limiter.acquire(scope, 1)).resolves.toBeUndefined();
  });
});

describe('FallbackQuotaStore', () => {
  it('falls back to memory when Redis is unreachable, logs once, never throws', async () => {
    const logger = new MemoryLogger();
    let connects = 0;
    const store = new FallbackQuotaStore('redis://unreachable:6379', logger, () => {
      connects += 1;
      return Promise.reject(new Error('connect ECONNREFUSED'));
    });
    expect(await store.increment('google:gemini', '2026-11-24')).toBe(1);
    expect(await store.increment('google:gemini', '2026-11-24')).toBe(2);
    expect(await store.get('google:gemini', '2026-11-24')).toBe(2);
    expect(store.backend).toBe('memory');
    expect(connects).toBe(1);
    expect(logger.warnings).toHaveLength(1);
    expect(logger.warnings[0]).toContain('in-memory counter');
  });

  it('switches to memory when a Redis command fails later', async () => {
    const logger = new MemoryLogger();
    let calls = 0;
    const redis: RedisCounter = {
      incrementWithTtl: () => {
        calls += 1;
        return calls === 1 ? Promise.resolve(1) : Promise.reject(new Error('socket closed'));
      },
      get: () => Promise.resolve(1),
      close: () => Promise.resolve(),
    };
    const store = new FallbackQuotaStore('redis://x', logger, () => Promise.resolve(redis));
    expect(await store.ready()).toBe('redis');
    expect(await store.increment('k', 'd')).toBe(1);
    expect(await store.increment('k', 'd')).toBe(1); // memory counter starts at 0
    expect(store.backend).toBe('memory');
    expect(logger.warnings).toHaveLength(1);
  });

  it('uses memory without warning when REDIS_URL is not set', async () => {
    const logger = new MemoryLogger();
    const store = new FallbackQuotaStore(undefined, logger);
    expect(await store.increment('k', 'd')).toBe(1);
    expect(store.backend).toBe('memory');
    expect(logger.warnings).toEqual([]);
  });
});

describe('limits reported by headers', () => {
  it('Mistral headers are parsed with unit and window', async () => {
    const { parseMistralHeaders } = await import('../src/providers/mistral.js');
    const headers = new Headers({
      'x-ratelimit-limit-req-minute': '2',
      'x-ratelimit-remaining-req-minute': '1',
      'x-ratelimit-limit-tokens-minute': '40000',
      'x-ratelimit-remaining-tokens-minute': '39988',
    });
    expect(parseMistralHeaders(headers)).toEqual(
      expect.arrayContaining([
        { label: 'requests/min', remaining: 1, limit: 2, unit: 'requests', window: 'minute' },
        { label: 'tokens/min', remaining: 39988, limit: 40000, unit: 'tokens', window: 'minute' },
      ]),
    );
  });

  it('Groq headers: requests per day, tokens per minute', async () => {
    const { parseGroqHeaders } = await import('../src/providers/groq.js');
    const headers = new Headers({
      'x-ratelimit-limit-requests': '1000',
      'x-ratelimit-remaining-requests': '999',
      'x-ratelimit-limit-tokens': '8000',
      'x-ratelimit-remaining-tokens': '7672',
    });
    expect(parseGroqHeaders(headers)).toEqual([
      { label: 'requests/day', remaining: 999, limit: 1000, unit: 'requests', window: 'day' },
      { label: 'tokens/min', remaining: 7672, limit: 8000, unit: 'tokens', window: 'minute' },
    ]);
  });

  it('reported limits only tighten the configuration', () => {
    const snapshot = {
      at: 0,
      entries: [
        {
          label: 'requests/min',
          remaining: 1,
          limit: 2,
          unit: 'requests' as const,
          window: 'minute' as const,
        },
        {
          label: 'tokens/min',
          remaining: 1,
          limit: 900_000,
          unit: 'tokens' as const,
          window: 'minute' as const,
        },
      ],
    };
    expect(mergeReportedLimits({ rpm: 50, tpm: 500_000 }, snapshot)).toEqual({
      rpm: 2,
      tpm: 500_000,
    });
    expect(mergeReportedLimits({ rpm: 50 }, undefined)).toEqual({ rpm: 50 });
  });

  it('a limit of 0 requests is quota exhausted (the chain skips the model)', async () => {
    const limiter = new RateLimiter(new FakeClock(), new MemoryQuotaStore());
    await expect(
      limiter.acquire({ key: 'mistral:small', limits: { rpm: 0 } }, 1),
    ).rejects.toBeInstanceOf(QuotaExhaustedError);
  });
});
