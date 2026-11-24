import { describe, expect, it } from 'vitest';
import { loadConfig, parseModelSpec, parseSpecList } from '../src/config.js';
import {
  CapabilityError,
  LlmConfigError,
  MissingKeyError,
  NotImplementedYetError,
} from '../src/errors.js';
import { resolveSetup } from '../src/registry.js';
import { FREE_KEYS, testClient } from './helpers.js';

describe('parseModelSpec', () => {
  it('splits on the first colon only', () => {
    expect(parseModelSpec('openrouter:google/gemma-4-31b-it:free')).toEqual({
      provider: 'openrouter',
      model: 'google/gemma-4-31b-it:free',
    });
    expect(parseModelSpec('groq:openai/gpt-oss-120b')).toEqual({
      provider: 'groq',
      model: 'openai/gpt-oss-120b',
    });
    expect(parseModelSpec('ollama:qwen3:8b').model).toBe('qwen3:8b');
  });

  it('rejects malformed specs and unknown providers', () => {
    expect(() => parseModelSpec('mistral')).toThrow(LlmConfigError);
    expect(() => parseModelSpec(':model')).toThrow(LlmConfigError);
    expect(() => parseModelSpec('mistral:')).toThrow(LlmConfigError);
    expect(() => parseModelSpec('openai:gpt-5')).toThrow(/unknown provider "openai"/);
  });

  it('parses fallback lists, "none" disables them', () => {
    expect(
      parseSpecList('google:gemini-3.8-flash, openrouter:google/gemma-4-31b-it:free', 'X').map(
        (s) => s.model,
      ),
    ).toEqual(['gemini-3.8-flash', 'google/gemma-4-31b-it:free']);
    expect(parseSpecList('none', 'X')).toEqual([]);
  });
});

describe('loadConfig', () => {
  it('defaults to the free profile and trims values', () => {
    const config = loadConfig({ GROQ_MAX_PROMPT_TOKENS: ' 4000 ', MISTRAL_API_KEY: '  ' });
    expect(config.LLM_PROFILE).toBe('free');
    expect(config.GROQ_MAX_PROMPT_TOKENS).toBe(4000);
    expect(config.MISTRAL_API_KEY).toBeUndefined();
    expect(config.LLM_RECORD_MODE).toBe('off');
    expect(config.LANGFUSE_HOST).toBe('https://cloud.langfuse.com');
  });

  it('fails clearly on invalid values', () => {
    expect(() => loadConfig({ LLM_PROFILE: 'cheap' })).toThrow(/LLM_PROFILE/);
    expect(() => loadConfig({ LANGFUSE_SAMPLE_RATE: '2' })).toThrow(/LANGFUSE_SAMPLE_RATE/);
  });
});

describe('profile resolution', () => {
  it('free profile resolves every role with zero AWS variables', () => {
    const setup = resolveSetup(loadConfig({ ...FREE_KEYS }));
    for (const role of Object.values(setup.roles)) {
      expect(role.errors, role.role).toEqual([]);
    }
    // Defaults measured on real free accounts in November 2026 (ADR 0001, revised): Mistral's
    // free plan has no access to mistral-large and 0 req/min on mistral-small.
    expect(setup.roles.agent.primary?.spec).toBe('google:gemini-3.5-flash-lite');
    expect(setup.roles.agent.fallbacks.map((m) => m.spec)).toEqual([
      'google:gemini-3.8-flash',
      'mistral:ministral-8b-latest',
      'groq:openai/gpt-oss-120b',
      'openrouter:google/gemma-4-31b-it:free',
    ]);
    expect(setup.roles.router.primary?.spec).toBe('groq:openai/gpt-oss-120b');
    expect(setup.roles.router.fallbacks.map((m) => m.spec)).toEqual([
      'google:gemini-3.5-flash-lite',
      'mistral:ministral-8b-latest',
    ]);
    expect(setup.roles.judge.primary?.spec).toBe('groq:openai/gpt-oss-120b');
    expect(setup.roles.vision.primary?.spec).toBe('google:gemini-3.8-flash');
    expect(setup.roles.embedding.primary?.spec).toBe('mistral:mistral-embed');
    expect(setup.roles.rerank.primary?.spec).toBe('google:gemini-3.5-flash-lite');
    expect(setup.roles.stt.primary?.spec).toBe('groq:whisper-large-v3');
    expect(setup.warnings).toEqual([]);
  });

  it('LLM_AGENT in the env changes the model without code change', () => {
    const { client } = testClient({ LLM_AGENT: 'groq:openai/gpt-oss-120b' });
    expect(client.getChatModel('agent').spec).toBe('groq:openai/gpt-oss-120b');
    expect(client.setup.roles.agent.source).toBe('env');
  });

  it('removes keyless fallbacks with a warning', () => {
    const { client } = testClient({ MISTRAL_API_KEY: undefined, OPENROUTER_API_KEY: undefined });
    const agent = client.setup.roles.agent;
    expect(agent.fallbacks.map((m) => m.spec)).toEqual([
      'google:gemini-3.8-flash',
      'groq:openai/gpt-oss-120b',
    ]);
    expect(client.setup.warnings).toEqual(
      expect.arrayContaining([
        expect.stringContaining(
          'fallback mistral:ministral-8b-latest removed from role "agent": MISTRAL_API_KEY is not set',
        ),
        expect.stringContaining('openrouter:google/gemma-4-31b-it:free removed from role "agent"'),
      ]),
    );
    expect(() => client.getChatModel('agent')).not.toThrow();
  });

  it('a keyless primary is a clear error naming the env variable', () => {
    const { client } = testClient({ GOOGLE_API_KEY: undefined });
    expect(() => client.getChatModel('agent')).toThrow(MissingKeyError);
    expect(() => client.getChatModel('agent')).toThrow(
      /google:gemini-3\.5-flash-lite but GOOGLE_API_KEY is not set/,
    );
    expect(() => client.getChatModel('vision')).toThrow(/GOOGLE_API_KEY/);
    // Other roles keep working.
    expect(() => client.getChatModel('router')).not.toThrow();
    expect(() => client.getEmbeddings()).not.toThrow();

    const noMistral = testClient({ MISTRAL_API_KEY: undefined }).client;
    expect(() => noMistral.getEmbeddings()).toThrow(/mistral:mistral-embed but MISTRAL_API_KEY/);
    expect(() => noMistral.getChatModel('agent')).not.toThrow();
  });

  it('replay mode needs no key', () => {
    const { client } = testClient({
      LLM_RECORD_MODE: 'replay',
      MISTRAL_API_KEY: undefined,
      GROQ_API_KEY: undefined,
      GOOGLE_API_KEY: undefined,
      OPENROUTER_API_KEY: undefined,
    });
    expect(() => client.getChatModel('agent')).not.toThrow();
    expect(() => client.getTranscriber()).not.toThrow();
  });

  it('capability mismatch is a clear error naming role, model and capability', () => {
    const { client } = testClient({ LLM_VISION: 'groq:openai/gpt-oss-120b' });
    expect(() => client.getChatModel('vision')).toThrow(CapabilityError);
    expect(() => client.getChatModel('vision')).toThrow(
      /role "vision" requires vision, structuredOutput but model groq:openai\/gpt-oss-120b lacks vision/,
    );
  });

  it('removes fallbacks that lack the role capabilities', () => {
    const { client } = testClient({
      LLM_VISION_FALLBACKS: 'groq:openai/gpt-oss-120b,mistral:mistral-large-latest',
    });
    expect(client.setup.roles.vision.fallbacks.map((m) => m.spec)).toEqual([
      'mistral:mistral-large-latest',
    ]);
    expect(client.setup.warnings.join('\n')).toContain(
      'groq:openai/gpt-oss-120b removed from role "vision": model groq:openai/gpt-oss-120b lacks vision',
    );
  });

  it('warns when judge and agent share a provider', () => {
    const { client } = testClient({ LLM_JUDGE: 'google:gemini-3.8-flash' });
    expect(client.setup.warnings.join('\n')).toContain(
      'judge and agent use the same provider (google)',
    );
  });

  it('stt=local and rerank=local are planned slots with a clear error', () => {
    const { client } = testClient({ LLM_STT: 'local', LLM_RERANK: 'local' });
    expect(() => client.getTranscriber()).toThrow(NotImplementedYetError);
    expect(() => client.getTranscriber()).toThrow(/whisper\.cpp.*LLM_STT=groq:whisper-large-v3/);
    expect(() => client.getReranker()).toThrow(/planned for phase 2; use LLM_RERANK=none/);
  });

  it('mixed profile without AWS variables fails only on the bedrock roles, clearly', () => {
    const { client } = testClient({ LLM_PROFILE: 'mixed' });
    expect(() => client.getChatModel('agent')).toThrow(/BEDROCK_CLAUDE_MODEL_ID is not set/);
    expect(() => client.getChatModel('router')).not.toThrow();
    expect(() => client.getEmbeddings()).not.toThrow();
  });

  it('mixed profile with AWS configured resolves bedrock aliases', () => {
    const { client } = testClient({
      LLM_PROFILE: 'mixed',
      AWS_REGION: 'eu-west-3',
      AWS_PROFILE: 'demo',
      BEDROCK_CLAUDE_MODEL_ID: 'eu.anthropic.claude-test',
    });
    const agent = client.setup.roles.agent;
    expect(agent.errors).toEqual([]);
    expect(agent.primary?.model).toBe('eu.anthropic.claude-test');
    expect(agent.fallbacks.map((m) => m.spec)).toEqual([
      'google:gemini-3.5-flash-lite',
      'groq:openai/gpt-oss-120b',
    ]);
    expect(client.setup.roles.judge.primary?.spec).toBe('groq:openai/gpt-oss-120b');
  });
});
