import { ChatMistralAI, MistralAIEmbeddings } from '@langchain/mistralai';
import { EMBEDDINGS_ONLY, MULTIMODAL_CHAT, TEXT_CHAT } from '../capabilities.js';
import type { ProviderDefinition } from '../provider.js';
import type { QuotaEntry } from '../ratelimit.js';

/**
 * Mistral (Free mode). Limits: ~1 request/s and ~500k tokens/min per model (ADR 0001, point 15),
 * but the real per-model limits of an account can be much lower: they are read from the response
 * headers and adopted by the limiter (ratelimit.ts, mergeReportedLimits).
 * Quota: Mistral documents only `X-RateLimit-Remaining`; every `x-ratelimit-remaining-*` header
 * returned is captured with the SDK's `responseHooks`.
 */

const PREFIX = 'x-ratelimit-remaining';

const WINDOW_LABELS = { minute: 'min', day: 'day', month: 'month' } as const;

/**
 * Observed in November 2026 (free tier): `x-ratelimit-{limit,remaining}-req-minute` and
 * `-tokens-minute`, per model. Unit and window are parsed from the suffix so that the limiter
 * can adopt the reported limits (a limit of 0 means the model is not usable on this account).
 */
export function parseMistralHeaders(headers: Headers): QuotaEntry[] {
  const entries: QuotaEntry[] = [];
  headers.forEach((value, name) => {
    const lower = name.toLowerCase();
    if (!lower.startsWith(PREFIX)) return;
    const remaining = Number(value);
    if (!Number.isFinite(remaining)) return;
    const suffix = lower.slice(PREFIX.length).replace(/^-/, '');
    const rawLimit = headers.get(`x-ratelimit-limit${suffix === '' ? '' : `-${suffix}`}`);
    const limit = rawLimit === null ? undefined : Number(rawLimit);
    const match = /^(req|requests|tokens)-(minute|day|month)$/.exec(suffix);
    const unit = match?.[1] === 'tokens' ? 'tokens' : match ? 'requests' : undefined;
    const window = match?.[2] as keyof typeof WINDOW_LABELS | undefined;
    entries.push({
      label:
        unit !== undefined && window !== undefined
          ? `${unit}/${WINDOW_LABELS[window]}`
          : suffix === ''
            ? 'requests (X-RateLimit-Remaining)'
            : suffix,
      remaining,
      ...(limit !== undefined && Number.isFinite(limit) ? { limit } : {}),
      ...(unit !== undefined ? { unit } : {}),
      ...(window !== undefined ? { window } : {}),
    });
  });
  return entries;
}

// Mistral Large 3, Medium 3 and Small 3.x accept images; codestral/ministral do not.
const VISION_MODELS = /(mistral-(large|medium|small)|pixtral)/;

export const mistralProvider: ProviderDefinition = {
  id: 'mistral',
  credentialHint: 'MISTRAL_API_KEY',
  hasCredentials: (config) => config.MISTRAL_API_KEY !== undefined,
  capabilities: (model) => {
    if (model.includes('embed')) return EMBEDDINGS_ONLY;
    return VISION_MODELS.test(model) ? MULTIMODAL_CHAT : TEXT_CHAT;
  },
  limits: (_model, config) => ({ rpm: config.RATE_LIMIT_MISTRAL_RPM ?? 50, tpm: 500_000 }),
  limitScope: 'model',
  quotaSource: 'headers',
  createChatModel: (model, context) =>
    Promise.resolve(
      new ChatMistralAI({
        model,
        apiKey: context.config.MISTRAL_API_KEY ?? '',
        // Retries and fallbacks are handled by resilience.ts.
        maxRetries: 0,
        streamUsage: true,
        responseHooks: [
          (response: Response) =>
            context.recordQuota(`mistral:${model}`, parseMistralHeaders(response.headers)),
        ],
      }),
    ),
  createEmbeddings: (model, context) =>
    Promise.resolve(
      new MistralAIEmbeddings({
        model,
        apiKey: context.config.MISTRAL_API_KEY ?? '',
        maxRetries: 0,
        responseHooks: [
          (response: Response) =>
            context.recordQuota(`mistral:${model}`, parseMistralHeaders(response.headers)),
        ],
      }),
    ),
};
