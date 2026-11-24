import { ChatGoogleGenerativeAI, GoogleGenerativeAIEmbeddings } from '@langchain/google-genai';
import { EMBEDDINGS_ONLY, MULTIMODAL_CHAT } from '../capabilities.js';
import type { ProviderDefinition } from '../provider.js';

/**
 * Google AI Studio (Gemini). Free quota counted PER MODEL: ~10 req/min, ~1 500 req/day depending
 * on the model (ADR 0001, point 15). The API returns no quota headers: the remaining quota comes
 * from the local counter (Redis, memory fallback).
 */
const OBSERVED_DAILY_LIMITS: Readonly<Record<string, number>> = { 'gemini-3.8-flash': 20 };

export const googleProvider: ProviderDefinition = {
  id: 'google',
  credentialHint: 'GOOGLE_API_KEY',
  hasCredentials: (config) => config.GOOGLE_API_KEY !== undefined,
  capabilities: (model) => {
    if (model.includes('embedding')) return EMBEDDINGS_ONLY;
    return { ...MULTIMODAL_CHAT, fast: model.includes('flash') };
  },
  // Limits reported by the API in 429 QuotaFailure details for gemini-3.8-flash (November
  // 2026): 5 requests/min and 20 requests/day on the free tier, far below the ~10/min and
  // ~1 500/day of ADR 0001 point 15. Other models keep the ADR values until verified.
  limits: (model, config) => ({
    rpm: config.RATE_LIMIT_GOOGLE_RPM ?? 5,
    rpd: OBSERVED_DAILY_LIMITS[model] ?? 1_500,
  }),
  limitScope: 'model',
  quotaSource: 'local',
  createChatModel: (model, context) =>
    Promise.resolve(
      new ChatGoogleGenerativeAI({
        model,
        apiKey: context.config.GOOGLE_API_KEY ?? '',
        maxRetries: 0,
      }),
    ),
  createEmbeddings: (model, context) =>
    Promise.resolve(
      new GoogleGenerativeAIEmbeddings({
        model,
        apiKey: context.config.GOOGLE_API_KEY ?? '',
        maxRetries: 0,
      }),
    ),
};
