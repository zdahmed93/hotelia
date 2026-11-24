import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { AIMessage, HumanMessage } from '@langchain/core/messages';
import { tool } from '@langchain/core/tools';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { HoteliaChatModel } from '../src/chat-model.js';
import type { Env } from '../src/config.js';
import { silentLogger } from '../src/logger.js';
import { createLlmClient } from '../src/models.js';
import { createFakeProvider, type FakeResponder } from '../src/providers/fake.js';
import { MemoryQuotaStore } from '../src/ratelimit.js';
import { withStructuredOutput } from '../src/structured.js';

/**
 * Shared provider contract (ADR 0001, points 13 and 14): every provider must pass a simple call,
 * a tool call, a structured output and a stream.
 *
 * - Real providers only when LLM_CONTRACT_LIVE=1 and not in CI
 *   (`pnpm --filter @hotelia/llm test:contract`, which loads the root .env); each provider
 *   without its key is reported as skipped. About 4 calls per provider.
 * - Otherwise (plain `pnpm test`, CI): the fake provider, then the same cases in replay mode.
 */

const live = process.env.LLM_CONTRACT_LIVE === '1' && process.env.CI === undefined;
const LIVE_TIMEOUT = 90_000;

const roomStatus = tool(() => 'clean', {
  name: 'get_room_status',
  description: 'Returns the housekeeping status of a hotel room',
  schema: z.object({ room: z.string().describe('Room number, e.g. "101"') }),
});

const capitalSchema = z.object({
  city: z.string().describe('Name of the capital city'),
  country: z.string().describe('Name of the country'),
});

const PROMPTS = {
  simple: 'Reply with the single word OK.',
  tool: 'What is the housekeeping status of room 312? Use the tool.',
  structured: 'What is the capital of France?',
  stream: 'Count from 1 to 5, separated by spaces.',
} as const;

function contractCases(makeModel: () => HoteliaChatModel, timeout?: number): void {
  it('simple call', { timeout }, async () => {
    const answer = await makeModel().invoke([new HumanMessage(PROMPTS.simple)]);
    expect(answer.text.trim().length).toBeGreaterThan(0);
  });

  it('tool call', { timeout }, async () => {
    const answer = await makeModel()
      .bindTools([roomStatus])
      .invoke([new HumanMessage(PROMPTS.tool)]);
    const call = answer.tool_calls?.[0];
    expect(call?.name).toBe('get_room_status');
    expect(String(call?.args.room)).toContain('312');
  });

  it('structured output (Zod)', { timeout }, async () => {
    const result = await withStructuredOutput(makeModel(), capitalSchema, {
      name: 'capital',
    }).invoke([new HumanMessage(PROMPTS.structured)]);
    expect(result.city).toMatch(/paris/i);
  });

  it('streaming', { timeout }, async () => {
    const chunks: string[] = [];
    for await (const chunk of await makeModel().stream([new HumanMessage(PROMPTS.stream)])) {
      chunks.push(chunk.text);
    }
    expect(chunks.length).toBeGreaterThan(0);
    expect(chunks.join('')).toMatch(/1.*2.*3/s);
  });
}

// ---------------------------------------------------------------------------------------------
// Real providers (local only)
// ---------------------------------------------------------------------------------------------

const KEY_OF: Record<string, string> = {
  mistral: 'MISTRAL_API_KEY',
  groq: 'GROQ_API_KEY',
  google: 'GOOGLE_API_KEY',
  openrouter: 'OPENROUTER_API_KEY',
  // No key: the native Ollama must be running with the model pulled.
  ollama: 'LLM_CONTRACT_OLLAMA',
};

/**
 * One chat model per provider; override with LLM_CONTRACT_TARGETS="provider:model,..." (e.g.
 * when a model's daily free quota is used up). Ollama runs only if LLM_CONTRACT_OLLAMA=1.
 */
const LIVE_TARGETS: { spec: string; key: string }[] = (
  process.env.LLM_CONTRACT_TARGETS ??
  'mistral:ministral-8b-latest,groq:openai/gpt-oss-120b,google:gemini-3.5-flash-lite,openrouter:google/gemma-4-31b-it:free,ollama:qwen3'
)
  .split(',')
  .map((spec) => spec.trim())
  .filter((spec) => spec !== '')
  .map((spec) => ({ spec, key: KEY_OF[spec.slice(0, spec.indexOf(':'))] ?? 'UNKNOWN_PROVIDER' }));

for (const target of LIVE_TARGETS) {
  const hasKey = (process.env[target.key] ?? '').trim() !== '';
  describe.skipIf(!live || !hasKey)(`provider contract (live): ${target.spec}`, () => {
    const env: Env = {
      ...process.env,
      LLM_AGENT: target.spec,
      LLM_AGENT_FALLBACKS: 'none',
      LLM_RECORD_MODE: 'off',
    };
    const client = createLlmClient({
      env,
      logger: silentLogger,
      quotaStore: new MemoryQuotaStore(),
    });
    contractCases(() => client.getChatModel('agent', { feature: 'llm-contract' }), LIVE_TIMEOUT);
  });
}

// ---------------------------------------------------------------------------------------------
// Fake provider + replay (CI and plain `pnpm test`)
// ---------------------------------------------------------------------------------------------

const scripted: FakeResponder = ({ messages, tools }) => {
  const question = messages.at(-1)?.text ?? '';
  const first = tools[0];
  if (first?.name === 'get_room_status') {
    return new AIMessage({
      content: '',
      tool_calls: [
        { id: 'call_1', name: 'get_room_status', args: { room: '312' }, type: 'tool_call' },
      ],
    });
  }
  if (first?.name === 'capital') {
    return new AIMessage({
      content: '',
      tool_calls: [
        {
          id: 'call_2',
          name: 'capital',
          args: { city: 'Paris', country: 'France' },
          type: 'tool_call',
        },
      ],
    });
  }
  return question === PROMPTS.stream ? '1 2 3 4 5' : 'OK';
};

function fakeEnv(mode: 'off' | 'record' | 'replay', dir: string): Env {
  return {
    LLM_AGENT: 'fake:contract',
    LLM_AGENT_FALLBACKS: 'none',
    LLM_RECORD_MODE: mode,
    LLM_RECORDINGS_DIR: dir,
  };
}

function fakeClientModel(mode: 'off' | 'record' | 'replay', dir: string): () => HoteliaChatModel {
  const client = createLlmClient({
    env: fakeEnv(mode, dir),
    providers: { fake: createFakeProvider({ responder: scripted }) },
    logger: silentLogger,
    quotaStore: new MemoryQuotaStore(),
  });
  return () => client.getChatModel('agent');
}

describe.skipIf(live)('provider contract: fake provider', () => {
  contractCases(fakeClientModel('off', '.unused'));
});

describe.skipIf(live)('provider contract: replay mode', () => {
  let dir = '';
  let replayModel: (() => HoteliaChatModel) | undefined;

  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'hotelia-llm-contract-'));
    // Record the four cases with the fake provider, then replay them without any provider.
    const record = fakeClientModel('record', dir);
    await record().invoke([new HumanMessage(PROMPTS.simple)]);
    await record()
      .bindTools([roomStatus])
      .invoke([new HumanMessage(PROMPTS.tool)]);
    await withStructuredOutput(record(), capitalSchema, { name: 'capital' }).invoke([
      new HumanMessage(PROMPTS.structured),
    ]);
    for await (const _ of await record().stream([new HumanMessage(PROMPTS.stream)])) {
      // consume
    }
    const client = createLlmClient({
      env: fakeEnv('replay', dir),
      providers: {
        fake: createFakeProvider({
          responder: () => {
            throw new Error('replay must not call the provider');
          },
        }),
      },
      logger: silentLogger,
      quotaStore: new MemoryQuotaStore(),
    });
    replayModel = () => client.getChatModel('agent');
  });

  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  contractCases(() => {
    if (replayModel === undefined) throw new Error('replay client not ready');
    return replayModel();
  });
});
