import { ChatGroq } from '@langchain/groq';
import { z } from 'zod';
import { AUDIO_ONLY, MULTIMODAL_CHAT, NO_CAPABILITIES, TEXT_CHAT } from '../capabilities.js';
import { HttpError, headerCapturingFetch, type ProviderDefinition } from '../provider.js';
import { headerNumber, type HeadersLike, type QuotaEntry } from '../ratelimit.js';

/**
 * Groq (free plan). gpt-oss-120b: 30 req/min, 1 000 req/day, 8 000 tokens/min; Whisper:
 * 20 req/min, 2 000 req/day (ADR 0001, point 15). Because of 8k tokens/min, Groq is only tried
 * when the prompt fits GROQ_MAX_PROMPT_TOKENS.
 *
 * Quota from response headers, captured with a custom `fetch` given to the SDK:
 * `x-ratelimit-*-requests` count per DAY, `x-ratelimit-*-tokens` per MINUTE.
 */

const GROQ_BASE_URL = 'https://api.groq.com/openai/v1';

export function parseGroqHeaders(headers: HeadersLike): QuotaEntry[] {
  const entries: QuotaEntry[] = [];
  const requests = headerNumber(headers, 'x-ratelimit-remaining-requests');
  if (requests !== undefined) {
    const limit = headerNumber(headers, 'x-ratelimit-limit-requests');
    entries.push({
      label: 'requests/day',
      remaining: requests,
      unit: 'requests',
      window: 'day',
      ...(limit === undefined ? {} : { limit }),
    });
  }
  const tokens = headerNumber(headers, 'x-ratelimit-remaining-tokens');
  if (tokens !== undefined) {
    const limit = headerNumber(headers, 'x-ratelimit-limit-tokens');
    entries.push({
      label: 'tokens/min',
      remaining: tokens,
      unit: 'tokens',
      window: 'minute',
      ...(limit === undefined ? {} : { limit }),
    });
  }
  return entries;
}

const transcriptionSchema = z.object({ text: z.string() }).loose();

export const groqProvider: ProviderDefinition = {
  id: 'groq',
  credentialHint: 'GROQ_API_KEY',
  hasCredentials: (config) => config.GROQ_API_KEY !== undefined,
  capabilities: (model) => {
    if (model.includes('whisper')) return AUDIO_ONLY;
    if (model.includes('guard')) return NO_CAPABILITIES;
    if (model.includes('llama-4')) return { ...MULTIMODAL_CHAT, fast: true };
    return { ...TEXT_CHAT, fast: true };
  },
  limits: (model, config) => {
    const rpm = config.RATE_LIMIT_GROQ_RPM ?? 25;
    if (model.includes('whisper')) return { rpm: Math.min(rpm, 20), rpd: 2_000 };
    return { rpm, rpd: 1_000, tpm: 8_000 };
  },
  limitScope: 'model',
  quotaSource: 'headers',
  maxPromptTokens: (config) => config.GROQ_MAX_PROMPT_TOKENS,
  createChatModel: (model, context) =>
    Promise.resolve(
      new ChatGroq({
        model,
        apiKey: context.config.GROQ_API_KEY ?? '',
        maxRetries: 0,
        fetch: headerCapturingFetch(context.fetch, (headers) =>
          context.recordQuota(`groq:${model}`, parseGroqHeaders(headers)),
        ),
      }),
    ),
  // OpenAI-compatible transcription endpoint, called directly (no extra SDK needed).
  createTranscriber: (model, context) => ({
    async transcribe(audio, options) {
      const form = new FormData();
      const blob = new Blob([new Uint8Array(audio.data)], {
        type: audio.mimeType ?? 'audio/wav',
      });
      form.append('file', blob, audio.filename ?? 'audio.wav');
      form.append('model', model);
      form.append('response_format', 'json');
      form.append('temperature', '0');
      if (options.language !== undefined) form.append('language', options.language);
      const response = await context.fetch(`${GROQ_BASE_URL}/audio/transcriptions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${context.config.GROQ_API_KEY ?? ''}` },
        body: form,
        ...(options.signal ? { signal: options.signal } : {}),
      });
      context.recordQuota(`groq:${model}`, parseGroqHeaders(response.headers));
      if (!response.ok) {
        const body = await response.text().catch(() => '');
        throw new HttpError(
          `Groq transcription failed with HTTP ${response.status}: ${body.slice(0, 300)}`,
          response.status,
          response.headers,
        );
      }
      const parsed = transcriptionSchema.parse(await response.json());
      return { text: parsed.text };
    },
  }),
};
