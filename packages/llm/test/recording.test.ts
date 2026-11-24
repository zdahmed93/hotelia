import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { AIMessage } from '@langchain/core/messages';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { answerInfo } from '../src/chat-model.js';
import { ReplayMissError } from '../src/errors.js';
import { findRepoRoot, resolveRecordingsDir } from '../src/recording.js';
import { testClient } from './helpers.js';

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'hotelia-llm-recordings-'));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const offline = {
  MISTRAL_API_KEY: undefined,
  GROQ_API_KEY: undefined,
  GOOGLE_API_KEY: undefined,
  OPENROUTER_API_KEY: undefined,
};

describe('record / replay', () => {
  it('replays a recorded answer identically without calling the provider', async () => {
    const recorder = testClient(
      { LLM_RECORD_MODE: 'record', LLM_RECORDINGS_DIR: dir },
      { google: () => 'recorded answer' },
    );
    const recorded = await recorder.client.getChatModel('agent').invoke('What time is breakfast?');
    expect(recorded.text).toBe('recorded answer');
    expect(await readdir(path.join(dir, 'agent'))).toHaveLength(1);

    const replayer = testClient(
      { LLM_RECORD_MODE: 'replay', LLM_RECORDINGS_DIR: dir, ...offline },
      { google: () => 'SHOULD NOT BE CALLED' },
    );
    const replayed = await replayer.client.getChatModel('agent').invoke('What time is breakfast?');
    expect(replayed.text).toBe(recorded.text);
    expect(answerInfo(replayed)).toMatchObject({ provider: 'google', replayed: true });
    expect(replayer.models.size).toBe(0);
  });

  it('replays tool calls and streams them as chunks', async () => {
    const recorder = testClient(
      { LLM_RECORD_MODE: 'record', LLM_RECORDINGS_DIR: dir },
      {
        google: () =>
          new AIMessage({
            content: 'Let me check.',
            tool_calls: [{ id: 'c1', name: 'lookup', args: { room: '312' }, type: 'tool_call' }],
          }),
      },
    );
    const tools = [
      { type: 'function', function: { name: 'lookup', parameters: { type: 'object' } } },
    ];
    await recorder.client.getChatModel('agent').bindTools(tools).invoke('Room 312?');

    const replayer = testClient({ LLM_RECORD_MODE: 'replay', LLM_RECORDINGS_DIR: dir, ...offline });
    const stream = await replayer.client.getChatModel('agent').bindTools(tools).stream('Room 312?');
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    expect(chunks.length).toBeGreaterThan(1);
    const full = chunks.reduce((acc, chunk) => acc.concat(chunk));
    expect(full.text).toBe('Let me check.');
    expect(full.tool_calls?.[0]).toMatchObject({ name: 'lookup', args: { room: '312' } });
    expect(replayer.models.size).toBe(0);
  });

  it('records a streamed answer and replays it with invoke', async () => {
    const recorder = testClient(
      { LLM_RECORD_MODE: 'record', LLM_RECORDINGS_DIR: dir },
      { google: () => 'streamed and recorded' },
    );
    for await (const _ of await recorder.client.getChatModel('agent').stream('hello')) {
      // consume
    }
    const replayer = testClient({ LLM_RECORD_MODE: 'replay', LLM_RECORDINGS_DIR: dir, ...offline });
    expect((await replayer.client.getChatModel('agent').invoke('hello')).text).toBe(
      'streamed and recorded',
    );
  });

  it('replays structured output', async () => {
    const schema = z.object({ topic: z.string(), score: z.number() });
    const answer = new AIMessage({
      content: '',
      tool_calls: [
        { id: 'c1', name: 'review', args: { topic: 'noise', score: 2 }, type: 'tool_call' },
      ],
    });
    const recorder = testClient(
      { LLM_RECORD_MODE: 'record', LLM_RECORDINGS_DIR: dir },
      { google: () => answer },
    );
    const first = await recorder.client
      .getStructuredModel('agent', schema, { name: 'review' })
      .invoke('Too noisy');
    const replayer = testClient({ LLM_RECORD_MODE: 'replay', LLM_RECORDINGS_DIR: dir, ...offline });
    const second = await replayer.client
      .getStructuredModel('agent', schema, { name: 'review' })
      .invoke('Too noisy');
    expect(second).toEqual(first);
    expect(second).toEqual({ topic: 'noise', score: 2 });
  });

  it('a replay miss is an explicit error, never a network call', async () => {
    const { client, models } = testClient({
      LLM_RECORD_MODE: 'replay',
      LLM_RECORDINGS_DIR: dir,
      ...offline,
    });
    await expect(client.getChatModel('agent').invoke('never recorded')).rejects.toBeInstanceOf(
      ReplayMissError,
    );
    await expect(client.getChatModel('agent').invoke('never recorded')).rejects.toThrow(
      /LLM_RECORD_MODE=replay: no recording for role "agent"/,
    );
    expect(models.size).toBe(0);
  });

  it('the key depends on role, model, messages and tools', async () => {
    const recorder = testClient({ LLM_RECORD_MODE: 'record', LLM_RECORDINGS_DIR: dir });
    await recorder.client.getChatModel('agent').invoke('same text');
    await recorder.client.getChatModel('router').invoke('same text');
    await recorder.client.getChatModel('agent').invoke('other text');
    await recorder.client
      .getChatModel('agent')
      .bindTools([{ type: 'function', function: { name: 't', parameters: { type: 'object' } } }])
      .invoke('same text');
    expect(await readdir(path.join(dir, 'agent'))).toHaveLength(3);
    expect(await readdir(path.join(dir, 'router'))).toHaveLength(1);
  });

  it('records and replays embeddings and transcriptions', async () => {
    const recorder = testClient({ LLM_RECORD_MODE: 'record', LLM_RECORDINGS_DIR: dir });
    const vectors = await recorder.client.getEmbeddings().embedDocuments(['a', 'b']);
    const audio = { data: new Uint8Array([1, 2, 3]) };
    const transcript = await recorder.client.getTranscriber().transcribe(audio, { language: 'fr' });

    const replayer = testClient({ LLM_RECORD_MODE: 'replay', LLM_RECORDINGS_DIR: dir, ...offline });
    expect(await replayer.client.getEmbeddings().embedDocuments(['a', 'b'])).toEqual(vectors);
    expect(await replayer.client.getTranscriber().transcribe(audio, { language: 'fr' })).toEqual(
      transcript,
    );
    await expect(replayer.client.getEmbeddings().embedQuery('c')).rejects.toBeInstanceOf(
      ReplayMissError,
    );
  });
});

describe('recordings directory', () => {
  it('resolves a relative LLM_RECORDINGS_DIR from the repository root, not the cwd', () => {
    const root = findRepoRoot();
    expect(path.basename(root)).not.toBe('llm');
    expect(resolveRecordingsDir('.llm-recordings')).toBe(path.join(root, '.llm-recordings'));
    expect(resolveRecordingsDir('/abs/dir')).toBe('/abs/dir');
  });
});
