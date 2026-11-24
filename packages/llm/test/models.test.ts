import { AIMessage } from '@langchain/core/messages';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { StructuredOutputError } from '../src/errors.js';
import type { FakeRequest } from '../src/providers/fake.js';
import { parseStructured } from '../src/structured.js';
import { initTracing, isTracingEnabled, shutdownTracing, traceTagList } from '../src/tracing.js';
import { MemoryLogger, testClient } from './helpers.js';

const ticketSchema = z.object({
  category: z.enum(['plumbing', 'electricity', 'other']),
  priority: z.enum(['low', 'high']),
  room: z.string(),
});

function toolAnswer(args: Record<string, unknown>, name = 'structured_output'): AIMessage {
  return new AIMessage({ content: '', tool_calls: [{ id: 'c1', name, args, type: 'tool_call' }] });
}

describe('structured output helper', () => {
  it('returns a typed, validated object (forced tool call)', async () => {
    const requests: FakeRequest[] = [];
    const { client } = testClient(
      {},
      {
        google: (request) => {
          requests.push(request);
          return toolAnswer({ category: 'plumbing', priority: 'high', room: '312' });
        },
      },
    );
    const ticket = await client
      .getStructuredModel('vision', ticketSchema)
      .invoke('Leak under the sink');
    expect(ticket).toEqual({ category: 'plumbing', priority: 'high', room: '312' });
    expect(requests[0]?.toolChoice).toBe('any');
    expect(requests[0]?.tools[0]?.parameters).toMatchObject({ type: 'object' });
  });

  it('throws StructuredOutputError with the Zod issues when the output does not match', async () => {
    const { client } = testClient(
      {},
      { google: () => toolAnswer({ category: 'fire', room: 312 }) },
    );
    const error = await client
      .getStructuredModel('vision', ticketSchema)
      .invoke('?')
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(StructuredOutputError);
    expect((error as StructuredOutputError).message).toMatch(/does not match the schema: category/);
    expect((error as StructuredOutputError).issues.length).toBeGreaterThanOrEqual(2);
  });

  it('accepts JSON text from models that ignore tool_choice, rejects prose', () => {
    const fenced = new AIMessage('```json\n{"category":"other","priority":"low","room":"1"}\n```');
    expect(parseStructured(ticketSchema, fenced)).toEqual({
      category: 'other',
      priority: 'low',
      room: '1',
    });
    expect(() => parseStructured(ticketSchema, new AIMessage('I think it is plumbing'))).toThrow(
      /answered with text instead of JSON/,
    );
  });
});

describe('getReranker', () => {
  const passages = [
    { id: 'a', text: 'Breakfast is served from 7 to 10.' },
    { id: 'b', text: 'Parking costs 15 euros per night.' },
    { id: 'c', text: 'Lost key card: check the guest ID, then encode a new card.' },
  ];

  it('LLM reranker orders passages by the ids returned, ignoring unknown ids', async () => {
    const { client } = testClient(
      {},
      { google: () => toolAnswer({ ids: ['c', 'zzz', 'a', 'c'] }, 'ranked_passages') },
    );
    const reranker = client.getReranker();
    expect(reranker.spec).toBe('google:gemini-3.5-flash-lite');
    const ranked = await reranker.rerank('lost key card', passages);
    expect(ranked.map((p) => p.id)).toEqual(['c', 'a']);
    expect(
      (await reranker.rerank('lost key card', passages, { topN: 1 })).map((p) => p.id),
    ).toEqual(['c']);
  });

  it('LLM_RERANK=none keeps the original order', async () => {
    const { client } = testClient({ LLM_RERANK: 'none' });
    const reranker = client.getReranker();
    expect(reranker.spec).toBe('none');
    expect((await reranker.rerank('q', passages, { topN: 2 })).map((p) => p.id)).toEqual([
      'a',
      'b',
    ]);
  });
});

describe('getEmbeddings / getTranscriber', () => {
  it('embeddings expose the model for collection naming and are rate limited', async () => {
    const { client } = testClient();
    const embeddings = client.getEmbeddings();
    expect(embeddings.spec).toBe('mistral:mistral-embed');
    expect(embeddings.collectionSuffix).toBe('mistral-embed');
    const [vector] = await embeddings.embedDocuments(['hello']);
    expect(vector).toHaveLength(8);
    expect(await embeddings.embedQuery('hello')).toEqual(vector);
    const usage = await client.limiter.usage({ key: 'mistral:mistral-embed', limits: {} });
    expect(usage.requestsToday).toBe(2);
  });

  it('transcriber of the stt role', async () => {
    const { client, tracer } = testClient();
    const result = await client
      .getTranscriber({ feature: '3.4' })
      .transcribe({ data: new Uint8Array(10) });
    expect(result.text).toBe('fake transcript (10 bytes)');
    expect(tracer.calls.at(-1)).toMatchObject({
      provider: 'groq',
      model: 'whisper-large-v3',
      role: 'stt',
      feature: '3.4',
    });
  });

  it('quota status: local counter for Google, headers for Groq once seen', async () => {
    const { client } = testClient();
    await client.getChatModel('vision').invoke('hi');
    const vision = client.setup.roles.vision.primary;
    if (vision === undefined) throw new Error('no vision model');
    expect(await client.quotaStatus(vision)).toEqual({
      source: 'local counter (memory)',
      entries: [{ label: 'requests/day', remaining: 19, limit: 20 }],
      usedToday: 1,
    });
    const router = client.setup.roles.router.primary;
    if (router === undefined) throw new Error('no router model');
    client.headerQuotas.record('groq:openai/gpt-oss-120b', [
      { label: 'requests/day', remaining: 998, limit: 1000 },
    ]);
    expect((await client.quotaStatus(router)).source).toBe('headers');
  });
});

describe('tracing', () => {
  it('is a silent no-op without Langfuse keys, and initTracing() is idempotent', async () => {
    const logger = new MemoryLogger();
    expect(initTracing({}, logger)).toBe(false);
    expect(initTracing({ LANGFUSE_PUBLIC_KEY: 'pk', LANGFUSE_SECRET_KEY: 'sk' }, logger)).toBe(
      false,
    );
    expect(isTracingEnabled()).toBe(false);
    expect(logger.infos).toEqual([]);
    await shutdownTracing();
  });

  it('with keys it starts once (no span is exported by this test)', async () => {
    const logger = new MemoryLogger();
    const env = {
      LANGFUSE_PUBLIC_KEY: 'pk-test',
      LANGFUSE_SECRET_KEY: 'sk-test',
      LANGFUSE_SAMPLE_RATE: '0',
    };
    expect(initTracing(env, logger)).toBe(true);
    expect(initTracing(env, logger)).toBe(true);
    expect(logger.infos).toHaveLength(1);
    await shutdownTracing();
    expect(isTracingEnabled()).toBe(false);
  });

  it('tags carry provider, model, role, profile, feature, hotel, cache and fallback', () => {
    expect(
      traceTagList({
        provider: 'mistral',
        model: 'mistral-large-latest',
        role: 'agent',
        profile: 'free',
        feature: '2.3',
        hotel: 'h-001',
        cache: 'miss',
        fallback: false,
      }),
    ).toEqual([
      'provider:mistral',
      'model:mistral-large-latest',
      'role:agent',
      'profile:free',
      'cache:miss',
      'fallback:no',
      'feature:2.3',
      'hotel:h-001',
    ]);
  });
});
