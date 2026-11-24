import { ChatOpenAI } from '@langchain/openai';
import { TEXT_CHAT } from '../capabilities.js';
import type { ProviderDefinition } from '../provider.js';

/**
 * OpenRouter `:free` models through its OpenAI-compatible API. 20 req/min and 50 req/day for the
 * whole account across `:free` models (ADR 0001, point 15): last-resort fallback only. No quota
 * headers: local counter.
 *
 * Capabilities are conservative (text only): vision support differs per routed model and is not
 * verified for the free ones.
 */
const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';

export const openrouterProvider: ProviderDefinition = {
  id: 'openrouter',
  credentialHint: 'OPENROUTER_API_KEY',
  hasCredentials: (config) => config.OPENROUTER_API_KEY !== undefined,
  capabilities: () => TEXT_CHAT,
  limits: (_model, config) => ({ rpm: config.RATE_LIMIT_OPENROUTER_RPM ?? 15, rpd: 50 }),
  limitScope: 'provider',
  quotaSource: 'local',
  createChatModel: (model, context) =>
    Promise.resolve(
      new ChatOpenAI({
        model,
        apiKey: context.config.OPENROUTER_API_KEY ?? '',
        maxRetries: 0,
        configuration: { baseURL: OPENROUTER_BASE_URL },
      }),
    ),
};
