/**
 * Test helpers for the packages that use @hotelia/llm (`@hotelia/llm/testing`): a client on the
 * fake provider, with an in-memory quota store and no logs. Never imported by application code.
 */
import type { Env } from './config.js';
import { silentLogger } from './logger.js';
import { createLlmClient, type LlmClient, type LlmClientOptions } from './models.js';
import { MemoryQuotaStore } from './ratelimit.js';

export { fakeEmbedding } from './providers/fake.js';
export { createFakeProvider, type FakeResponder } from './providers/fake.js';

/**
 * A client whose roles default to the fake provider: no key, no network, deterministic. Pass
 * `env` to override a role (`{ LLM_AGENT: 'fake:procedures' }`) and `providers` to script the
 * fake answers.
 */
export function createTestLlmClient(
  env: Env = {},
  options: Omit<LlmClientOptions, 'env'> = {},
): LlmClient {
  return createLlmClient({
    env: {
      LLM_PROFILE: 'free',
      LLM_RECORD_MODE: 'off',
      LLM_ROUTER: 'fake:router',
      LLM_AGENT: 'fake:agent',
      LLM_AGENT_FALLBACKS: 'none',
      LLM_JUDGE: 'fake:judge',
      LLM_EMBEDDING: 'fake:embed',
      LLM_RERANK: 'none',
      ...env,
    },
    logger: silentLogger,
    quotaStore: new MemoryQuotaStore(),
    ...options,
  });
}
