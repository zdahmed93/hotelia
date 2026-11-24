import { AIMessage, AIMessageChunk, HumanMessage } from '@langchain/core/messages';
import { ChatGenerationChunk } from '@langchain/core/outputs';
import { tool } from '@langchain/core/tools';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { answerInfo } from '../src/chat-model.js';
import { AllModelsFailedError } from '../src/errors.js';
import { FakeChatModel, type FakeRequest } from '../src/providers/fake.js';
import { PROVIDERS } from '../src/registry.js';
import { backoffDelay, classifyError, retryAfterMs, withRetry } from '../src/resilience.js';
import { httpError, testClient as baseTestClient } from './helpers.js';

/**
 * These tests exercise the retry / fallback mechanics, not the profile defaults (covered in
 * config.test.ts): they pin an explicit agent chain through the env, as a developer would.
 */
const AGENT_CHAIN = {
  LLM_AGENT: 'mistral:mistral-large-latest',
  LLM_AGENT_FALLBACKS:
    'google:gemini-3.8-flash,groq:openai/gpt-oss-120b,openrouter:google/gemma-4-31b-it:free',
};

const testClient = (
  env: Record<string, string | undefined> = {},
  ...rest: Parameters<typeof baseTestClient> extends [unknown?, ...infer R] ? R : never
): ReturnType<typeof baseTestClient> => baseTestClient({ ...AGENT_CHAIN, ...env }, ...rest);

describe('classifyError', () => {
  it('recognises 429, 5xx, client errors, network errors and aborts', () => {
    expect(classifyError(httpError(429, { 'retry-after': '2' }))).toMatchObject({
      kind: 'rate_limit',
      retryable: true,
      retryAfterMs: 2000,
    });
    expect(classifyError(httpError(503))).toMatchObject({ kind: 'server', retryable: true });
    expect(classifyError(httpError(401))).toMatchObject({
      kind: 'client',
      retryable: false,
      fallback: true,
    });
    expect(classifyError(Object.assign(new Error('x'), { statusCode: 429 })).kind).toBe(
      'rate_limit',
    );
    expect(classifyError(new Error('[429 Too Many Requests] quota')).kind).toBe('rate_limit');
    expect(classifyError(new TypeError('fetch failed')).kind).toBe('network');
    const abort = new Error('aborted');
    abort.name = 'AbortError';
    expect(classifyError(abort)).toMatchObject({ kind: 'abort', fallback: false });
  });

  it("reads Google's RetryInfo delay", () => {
    expect(
      retryAfterMs(Object.assign(new Error('x'), { errorDetails: [{ retryDelay: '13s' }] })),
    ).toBe(13_000);
    expect(retryAfterMs(new Error('Please retry in 4.5s.'))).toBe(4_500);
  });
});

describe('withRetry', () => {
  it('backs off exponentially with jitter, then rethrows', async () => {
    const sleeps: number[] = [];
    let calls = 0;
    await expect(
      withRetry(
        () => {
          calls += 1;
          return Promise.reject(httpError(500));
        },
        { maxRetries: 3, sleep: (ms) => (sleeps.push(ms), Promise.resolve()), random: () => 0.5 },
      ),
    ).rejects.toThrow('500');
    expect(calls).toBe(4);
    expect(sleeps).toEqual([750, 1500, 3000]);
    expect(backoffDelay(10, 1000, 20_000, () => 1)).toBe(20_000);
  });

  it('honours Retry-After and gives up at once when it is too long', async () => {
    const sleeps: number[] = [];
    const sleep = (ms: number): Promise<void> => (sleeps.push(ms), Promise.resolve());
    let calls = 0;
    const result = await withRetry(
      () =>
        ++calls === 1
          ? Promise.reject(httpError(429, { 'retry-after': '3' }))
          : Promise.resolve('ok'),
      { maxRetries: 3, sleep },
    );
    expect(result).toBe('ok');
    expect(sleeps).toEqual([3000]);
    await expect(
      withRetry(() => Promise.reject(httpError(429, { 'retry-after': '3600' })), {
        maxRetries: 3,
        sleep,
      }),
    ).rejects.toThrow('429');
    expect(sleeps).toEqual([3000]);
  });

  it('does not retry client errors', async () => {
    let calls = 0;
    await expect(
      withRetry(() => (calls++, Promise.reject(httpError(400))), {
        maxRetries: 3,
        sleep: () => Promise.resolve(),
      }),
    ).rejects.toThrow();
    expect(calls).toBe(1);
  });
});

describe('fallback chain', () => {
  it('a 429 on the primary is retried, then the next provider answers (tagged fallback)', async () => {
    let mistralCalls = 0;
    const { client, tracer, logger, clock } = testClient(
      {},
      {
        mistral: () => {
          mistralCalls += 1;
          throw httpError(429, { 'retry-after': '1' });
        },
        google: () => 'answer from gemini',
      },
    );
    const answer = await client
      .getChatModel('agent', { feature: '2.2', hotel: 'h-001' })
      .invoke('Hello');
    expect(answer.text).toBe('answer from gemini');
    expect(mistralCalls).toBe(4); // 1 call + LLM_MAX_RETRIES (3)
    expect(clock.sleeps).toEqual([1000, 1000, 1000]);
    expect(answerInfo(answer)).toMatchObject({ provider: 'google', fallback: true });
    expect(tracer.calls.at(-1)).toMatchObject({
      provider: 'google',
      model: 'gemini-3.8-flash',
      role: 'agent',
      profile: 'free',
      feature: '2.2',
      hotel: 'h-001',
      cache: 'miss',
      fallback: true,
      fallbackFrom: 'mistral:mistral-large-latest',
    });
    expect(tracer.calls[0]).toMatchObject({ provider: 'mistral', fallback: false });
    expect(logger.warnings.join('\n')).toContain(
      'role agent: mistral:mistral-large-latest failed (rate_limit',
    );
    expect(logger.warnings.join('\n')).toContain('falling back to google:gemini-3.8-flash');
  });

  it('skips Groq without calling it when the prompt exceeds GROQ_MAX_PROMPT_TOKENS', async () => {
    const { client, models, logger } = testClient(
      { GROQ_MAX_PROMPT_TOKENS: '100' },
      {
        mistral: () => Promise.reject(httpError(503)),
        google: () => Promise.reject(httpError(400)),
        openrouter: () => 'answer from openrouter',
      },
    );
    const longPrompt = 'word '.repeat(400);
    const answer = await client.getChatModel('agent').invoke(longPrompt);
    expect(answer.text).toBe('answer from openrouter');
    expect(models.get('groq:openai/gpt-oss-120b')).toBeUndefined();
    expect(logger.warnings.join('\n')).toMatch(/groq:openai\/gpt-oss-120b skipped \(budget/);
  });

  it('uses Groq when the prompt fits its budget', async () => {
    const { client } = testClient(
      {},
      {
        mistral: () => Promise.reject(httpError(503)),
        google: () => Promise.reject(httpError(503)),
        groq: () => 'answer from groq',
      },
    );
    const answer = await client.getChatModel('agent').invoke('short question');
    expect(answer.text).toBe('answer from groq');
  });

  it('reports every failure when the whole chain fails', async () => {
    const failing = (): never => {
      throw httpError(401);
    };
    const { client } = testClient(
      {},
      { mistral: failing, google: failing, groq: failing, openrouter: failing },
    );
    const error = await client
      .getChatModel('agent')
      .invoke('hi')
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AllModelsFailedError);
    expect((error as AllModelsFailedError).failures.map((f) => f.spec)).toEqual([
      'mistral:mistral-large-latest',
      'google:gemini-3.8-flash',
      'groq:openai/gpt-oss-120b',
      'openrouter:google/gemma-4-31b-it:free',
    ]);
  });

  it('falls back on timeout (LLM_TIMEOUT_MS) without retrying', async () => {
    let mistralCalls = 0;
    const { client } = testClient(
      { LLM_TIMEOUT_MS: '20' },
      {
        mistral: () => {
          mistralCalls += 1;
          return new Promise<string>(() => undefined);
        },
        google: () => 'fast answer',
      },
    );
    const answer = await client.getChatModel('agent').invoke('hi');
    expect(answer.text).toBe('fast answer');
    expect(mistralCalls).toBe(1);
  });

  it('passes bound tools and tool_choice to the provider model', async () => {
    const requests: FakeRequest[] = [];
    const { client } = testClient(
      {},
      {
        mistral: (request) => {
          requests.push(request);
          return new AIMessage({
            content: '',
            tool_calls: [
              { id: 'c1', name: 'get_weather', args: { city: 'Lyon' }, type: 'tool_call' },
            ],
          });
        },
      },
    );
    const weather = tool(() => 'sunny', {
      name: 'get_weather',
      description: 'Weather of a city',
      schema: z.object({ city: z.string() }),
    });
    const answer = await client
      .getChatModel('agent')
      .bindTools([weather], { tool_choice: 'any' })
      .invoke([new HumanMessage('Weather in Lyon?')]);
    expect(answer.tool_calls?.[0]).toMatchObject({ name: 'get_weather', args: { city: 'Lyon' } });
    expect(requests[0]?.tools.map((t) => t.name)).toEqual(['get_weather']);
    expect(requests[0]?.toolChoice).toBe('any');
  });
});

describe('streaming', () => {
  it('streams chunks from the primary', async () => {
    const { client } = testClient({}, { mistral: () => 'one two three' });
    const pieces: string[] = [];
    for await (const chunk of await client.getChatModel('agent').stream('hi'))
      pieces.push(chunk.text);
    expect(pieces.join('')).toBe('one two three');
    expect(pieces.length).toBeGreaterThan(1);
  });

  it('falls back before the first chunk', async () => {
    const { client } = testClient(
      {},
      { mistral: () => Promise.reject(httpError(500)), google: () => 'streamed by gemini' },
    );
    let text = '';
    let provider: string | undefined;
    for await (const chunk of await client.getChatModel('agent').stream('hi')) {
      text += chunk.text;
      provider = answerInfo(chunk)?.provider ?? provider;
    }
    expect(text).toBe('streamed by gemini');
    expect(provider).toBe('google');
  });

  it('closes the provider stream when the consumer stops early (no quota burnt)', async () => {
    /** Long provider stream that records how far it was read and whether it was closed. */
    class ProbeStream extends FakeChatModel {
      pulled = 0;
      closed = false;
      override async *_streamResponseChunks(): AsyncGenerator<ChatGenerationChunk> {
        try {
          for (let i = 0; i < 1_000; i += 1) {
            this.pulled += 1;
            await Promise.resolve();
            const text = `w${i} `;
            yield new ChatGenerationChunk({ message: new AIMessageChunk(text), text });
          }
        } finally {
          this.closed = true;
        }
      }
    }
    const probe = new ProbeStream({
      provider: 'mistral',
      model: 'mistral-large-latest',
      responder: () => '',
    });
    const { client } = testClient(
      {},
      {},
      {
        providers: {
          mistral: { ...PROVIDERS.mistral, createChatModel: () => Promise.resolve(probe) },
        },
      },
    );
    for await (const chunk of await client.getChatModel('agent').stream('hi')) {
      expect(chunk.text).toBe('w0 ');
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(probe.closed).toBe(true);
    expect(probe.pulled).toBeLessThan(1_000);
  });
});

describe('limits learned from headers', () => {
  it('after a response reporting 0 requests/min, the model is skipped without being called', async () => {
    let mistralCalls = 0;
    const { client } = testClient(
      {},
      {
        mistral: () => {
          mistralCalls += 1;
          throw httpError(429);
        },
        google: () => 'gemini',
      },
    );
    client.headerQuotas.record('mistral:mistral-large-latest', [
      { label: 'requests/min', remaining: 0, limit: 0, unit: 'requests', window: 'minute' },
    ]);
    expect((await client.getChatModel('agent').invoke('hi')).text).toBe('gemini');
    expect(mistralCalls).toBe(0);
  });

  it('a reported per-minute limit makes the limiter wait instead of getting a 429', async () => {
    const { client, clock } = testClient({}, { mistral: () => 'ok' });
    client.headerQuotas.record('mistral:mistral-large-latest', [
      { label: 'requests/min', remaining: 1, limit: 2, unit: 'requests', window: 'minute' },
    ]);
    const agent = client.getChatModel('agent');
    await agent.invoke('1');
    await agent.invoke('2');
    expect(clock.sleeps).toEqual([]);
    await agent.invoke('3');
    expect(clock.sleeps).toEqual([60_000]);
  });
});

describe('daily quota refused by the provider', () => {
  it('a 429 with a long Retry-After skips the model for the rest of the UTC day', async () => {
    let googleCalls = 0;
    const { client } = testClient(
      { MISTRAL_API_KEY: undefined, LLM_AGENT: 'google:gemini-3.8-flash' },
      {
        google: () => {
          googleCalls += 1;
          throw httpError(429, { 'retry-after': String(18 * 3600) });
        },
        groq: () => 'groq',
      },
    );
    const agent = client.getChatModel('agent');
    expect((await agent.invoke('first')).text).toBe('groq');
    expect((await agent.invoke('second')).text).toBe('groq');
    expect(googleCalls).toBe(1);
  });
});
