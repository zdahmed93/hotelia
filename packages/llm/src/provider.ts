import type { Embeddings } from '@langchain/core/embeddings';
import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import type { Capabilities } from './capabilities.js';
import type { LlmConfig, ProviderId } from './config.js';
import type { HeadersLike, QuotaEntry, RateLimits } from './ratelimit.js';

/**
 * What a provider file exports (ADR 0001, point 14). Adding a provider = one file in
 * `providers/` implementing this interface + one entry in the registry + its key in
 * `.env.example` + the shared contract test.
 */

export interface ProviderContext {
  config: LlmConfig;
  /** Records the remaining quota read from response headers for `provider:model`. */
  recordQuota(spec: string, entries: QuotaEntry[]): void;
  /** Fetch used for direct HTTP calls (transcription); injectable for tests. */
  fetch: typeof fetch;
}

export interface AudioInput {
  data: Uint8Array;
  filename?: string;
  mimeType?: string;
}

export interface TranscribeOptions {
  /** ISO-639-1 language hint (e.g. "fr"). */
  language?: string;
  signal?: AbortSignal;
}

export interface Transcription {
  text: string;
  language?: string;
  durationSeconds?: number;
}

export interface RawTranscriber {
  transcribe(audio: AudioInput, options: TranscribeOptions): Promise<Transcription>;
}

/** How the remaining quota of a provider is known (shown by llm:check and the Models screen). */
export type QuotaSource = 'headers' | 'local' | 'none';

export interface ProviderDefinition {
  id: ProviderId;
  /** Env variable(s) that hold the credential, quoted in error messages. */
  credentialHint: string | undefined;
  hasCredentials(config: LlmConfig): boolean;
  /** Maps aliases to the provider model id; throws LlmConfigError when it cannot. */
  resolveModel?(model: string, config: LlmConfig): string;
  capabilities(model: string): Capabilities;
  /** Default client-side limits for this model (ADR 0001, point 15), env overrides applied. */
  limits(model: string, config: LlmConfig): RateLimits;
  /** Whether the provider counts its free quota per model or for the whole account. */
  limitScope: 'model' | 'provider';
  quotaSource: QuotaSource;
  /** Prompt budget: above it, the provider is skipped in a chain without being called. */
  maxPromptTokens?(config: LlmConfig): number;
  createChatModel?(model: string, context: ProviderContext): Promise<BaseChatModel>;
  createEmbeddings?(model: string, context: ProviderContext): Promise<Embeddings>;
  createTranscriber?(model: string, context: ProviderContext): RawTranscriber;
}

/** HTTP error raised by direct calls, shaped like SDK errors (status + headers) for resilience. */
export class HttpError extends Error {
  override readonly name = 'HttpError';
  constructor(
    message: string,
    readonly status: number,
    readonly headers: HeadersLike,
  ) {
    super(message);
  }
}

/** Wraps `fetch` so that every response's headers go to `onHeaders` (quota capture). */
export function headerCapturingFetch(
  baseFetch: typeof fetch,
  onHeaders: (headers: Headers) => void,
): typeof fetch {
  return async (input, init) => {
    const response = await baseFetch(input, init);
    onHeaders(response.headers);
    return response;
  };
}
