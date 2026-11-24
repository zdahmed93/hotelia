import { Embeddings } from '@langchain/core/embeddings';
import type { BaseLanguageModelInput } from '@langchain/core/language_models/base';
import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import type { Runnable } from '@langchain/core/runnables';
import { z } from 'zod';
import type { ChatRole, Role } from './capabilities.js';
import { HoteliaChatModel, type CallTags, type ChatCandidate, type Runtime } from './chat-model.js';
import { loadConfig, type Env, type LlmConfig } from './config.js';
import { LlmConfigError, ReplayMissError, errorMessage } from './errors.js';
import { consoleLogger, type Logger } from './logger.js';
import { renderPrompt, loadPrompt } from './prompts.js';
import type {
  AudioInput,
  ProviderContext,
  RawTranscriber,
  TranscribeOptions,
  Transcription,
} from './provider.js';
import {
  FallbackQuotaStore,
  HeaderQuotaRegistry,
  RateLimiter,
  estimateTokens,
  mergeReportedLimits,
  systemClock,
  type Clock,
  type LimitScope,
  type QuotaEntry,
  type QuotaStore,
} from './ratelimit.js';
import { Recorder, jsonCodec, recordingKey, sha256 } from './recording.js';
import {
  PROVIDERS,
  assertRoleUsable,
  resolveSetup,
  type ProviderRegistry,
  type ResolvedModel,
  type ResolvedSetup,
} from './registry.js';
import {
  RETRY_SKIPPED_TAG,
  TimeoutError,
  describeError,
  isLongRateLimit,
  raceAbort,
  scarceDailyQuotaReason,
  timeoutSignal,
  withRetry,
  type FallbackEvent,
} from './resilience.js';
import { invokeStructured, withStructuredOutput, type StructuredOptions } from './structured.js';
import { langfuseTracer, type TraceTags, type Tracer } from './tracing.js';

/**
 * The only public API used by application code: models are requested by ROLE.
 * `getChatModel(role)`, `getEmbeddings()`, `getReranker()`, `getTranscriber()`.
 *
 * The module-level functions use a default client built lazily from `process.env` (loaded by the
 * process beforehand). Tests and scripts build their own client with `createLlmClient()`.
 */

export interface LlmClientOptions {
  env?: Env;
  /** Replace provider definitions (tests: fake providers impersonating real ids). */
  providers?: Partial<ProviderRegistry>;
  clock?: Clock;
  logger?: Logger;
  quotaStore?: QuotaStore;
  tracer?: Tracer;
  random?: () => number;
  fetch?: typeof fetch;
  onFallback?: (event: FallbackEvent) => void;
}

export interface Passage {
  id: string;
  text: string;
}

export interface RerankOptions {
  /** Keep the N best passages (default: all of them, reordered). */
  topN?: number;
}

export interface Reranker {
  /** "provider:model", or "none" when reranking is disabled. */
  readonly spec: string;
  rerank<P extends Passage>(
    query: string,
    passages: readonly P[],
    options?: RerankOptions,
  ): Promise<P[]>;
}

export interface Transcriber {
  readonly spec: string;
  transcribe(audio: AudioInput, options?: TranscribeOptions): Promise<Transcription>;
}

export type QuotaSourceLabel =
  'headers' | 'local counter (redis)' | 'local counter (memory)' | 'none' | 'unknown';

export interface QuotaStatus {
  source: QuotaSourceLabel;
  entries: QuotaEntry[];
  /** Requests counted locally today for this limiter key. */
  usedToday: number;
}

const transcriptionSchema = z.object({
  text: z.string(),
  language: z.string().optional(),
  durationSeconds: z.number().optional(),
});
const vectorsSchema = z.array(z.array(z.number()));
const rerankSchema = z.object({
  ids: z.array(z.string()).describe('Ids of the relevant passages, most relevant first'),
});

/** Passage text sent to the reranker is truncated to keep one request small. */
const MAX_PASSAGE_CHARS = 1_500;

/**
 * Passages are data: their text and ids are escaped so that a chunk containing `</passage>` and
 * instructions cannot close its own tag and pose as a new passage or as instructions.
 */
export function escapeMarkup(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Every input passage comes back exactly once: first those ranked by the model (ids checked
 * against the input, raw or escaped as shown in the prompt; unknown and duplicate ids ignored),
 * then the ones it omitted, in retrieval order.
 */
export function mergeRanking<P extends Passage>(
  passages: readonly P[],
  rankedIds: readonly string[],
): P[] {
  const byId = new Map<string, P>();
  for (const p of passages) {
    byId.set(escapeMarkup(p.id), p);
    byId.set(p.id, p);
  }
  const seen = new Set<P>();
  const ordered: P[] = [];
  for (const id of rankedIds) {
    const passage = byId.get(id);
    if (passage !== undefined && !seen.has(passage)) {
      seen.add(passage);
      ordered.push(passage);
    }
  }
  for (const p of passages) if (!seen.has(p)) ordered.push(p);
  return ordered;
}

export class LlmClient {
  readonly config: LlmConfig;
  readonly setup: ResolvedSetup;
  readonly providers: ProviderRegistry;
  readonly headerQuotas = new HeaderQuotaRegistry();
  readonly limiter: RateLimiter;
  private readonly runtime: Runtime;
  private readonly context: ProviderContext;
  private readonly chatModels = new Map<string, Promise<BaseChatModel>>();
  private readonly embeddingModels = new Map<string, Promise<Embeddings>>();

  constructor(options: LlmClientOptions = {}) {
    this.config = loadConfig(options.env ?? process.env);
    this.providers = { ...PROVIDERS, ...options.providers };
    this.setup = resolveSetup(this.config, this.providers);
    const logger = options.logger ?? consoleLogger;
    const clock = options.clock ?? systemClock;
    const store = options.quotaStore ?? new FallbackQuotaStore(this.config.REDIS_URL, logger);
    this.limiter = new RateLimiter(clock, store);
    this.runtime = {
      config: this.config,
      limiter: this.limiter,
      clock,
      logger,
      recorder: new Recorder(this.config.LLM_RECORD_MODE, this.config.LLM_RECORDINGS_DIR, logger),
      tracer: options.tracer ?? langfuseTracer,
      random: options.random ?? Math.random,
      ...(options.onFallback ? { onFallback: options.onFallback } : {}),
    };
    this.context = {
      config: this.config,
      recordQuota: (spec, entries) => this.headerQuotas.record(spec, entries, clock.now()),
      fetch: options.fetch ?? globalThis.fetch,
    };
  }

  get recorder(): Recorder {
    return this.runtime.recorder;
  }

  /** Limiter key and limits: configured defaults, tightened by limits reported in headers. */
  scopeOf(model: ResolvedModel): LimitScope {
    const key =
      model.provider.limitScope === 'model'
        ? `${model.provider.id}:${model.model}`
        : model.provider.id;
    const configured = model.provider.limits(model.model, this.config);
    const reported = this.headerQuotas.get(`${model.provider.id}:${model.model}`);
    return { key, limits: mergeReportedLimits(configured, reported) };
  }

  private candidate(model: ResolvedModel): ChatCandidate {
    const factory = model.provider.createChatModel;
    const maxPromptTokens = model.provider.maxPromptTokens?.(this.config);
    return {
      spec: model.spec,
      provider: model.provider.id,
      model: model.model,
      scope: () => this.scopeOf(model),
      toolCalling: model.capabilities.toolCalling,
      ...(maxPromptTokens === undefined ? {} : { maxPromptTokens }),
      create: () => {
        if (factory === undefined) {
          return Promise.reject(new LlmConfigError(`${model.spec} has no chat model`));
        }
        let created = this.chatModels.get(model.spec);
        if (created === undefined) {
          created = factory(model.model, this.context);
          this.chatModels.set(model.spec, created);
        }
        return created;
      },
    };
  }

  /**
   * Chat model of a role, with its fallback chain. Throws a clear LlmConfigError at once if the
   * role cannot work (missing primary key, missing capability, planned-only option).
   */
  getChatModel(role: ChatRole, tags: CallTags = {}): HoteliaChatModel {
    const resolved = this.setup.roles[role];
    assertRoleUsable(resolved);
    if (resolved.primary === undefined) {
      throw new LlmConfigError(`role "${role}" has no model (${resolved.setting})`);
    }
    return new HoteliaChatModel({
      role,
      candidates: [resolved.primary, ...resolved.fallbacks].map((m) => this.candidate(m)),
      runtime: this.runtime,
      tags,
    });
  }

  /** Chat model of a role whose output is validated against a Zod schema (structured.ts). */
  getStructuredModel<S extends z.ZodType>(
    role: ChatRole,
    schema: S,
    options: StructuredOptions & CallTags = {},
  ): Runnable<BaseLanguageModelInput, z.output<S>> {
    return withStructuredOutput(this.getChatModel(role, options), schema, options);
  }

  private traceTags(role: Role, model: ResolvedModel, tags: CallTags): TraceTags {
    return {
      provider: model.provider.id,
      model: model.model,
      role,
      profile: this.config.LLM_PROFILE,
      cache: tags.cache ?? 'miss',
      fallback: false,
      ...(tags.feature === undefined ? {} : { feature: tags.feature }),
      ...(tags.hotel === undefined ? {} : { hotel: tags.hotel }),
    };
  }

  /** Limiter + retry + timeout around a direct call (embeddings, transcription). No fallback. */
  private async directCall<T>(
    role: Role,
    model: ResolvedModel,
    tags: CallTags,
    tokens: number,
    signal: AbortSignal | undefined,
    call: (signal: AbortSignal) => Promise<T>,
  ): Promise<T> {
    const { clock, config, random, logger, limiter } = this.runtime;
    return withRetry(
      async () => {
        const scope = this.scopeOf(model);
        await limiter.acquire(scope, tokens, signal);
        const timer = timeoutSignal(config.LLM_TIMEOUT_MS, signal);
        try {
          return await raceAbort(call(timer.signal), timer.signal);
        } catch (error) {
          if (isLongRateLimit(error)) limiter.markExhausted(scope.key);
          if (timer.timedOut()) {
            throw new TimeoutError(`${model.spec} timed out after ${config.LLM_TIMEOUT_MS} ms`);
          }
          throw error;
        } finally {
          timer.clear();
        }
      },
      {
        maxRetries: config.LLM_MAX_RETRIES,
        sleep: (ms, s) => clock.sleep(ms, s),
        random,
        ...(signal ? { signal } : {}),
        onRetry: ({ attempt, delayMs, error }) =>
          logger.warn(
            `role ${role}: ${model.spec} retry ${attempt}/${config.LLM_MAX_RETRIES} in ${delayMs} ms after ${describeError(error)}`,
          ),
        noTransientRetry: () => scarceDailyQuotaReason(this.scopeOf(model).limits),
        onNoRetry: ({ error, reason }) => {
          const message = `role ${role}: ${model.spec} not retried after ${describeError(error)} (${reason})`;
          logger.warn(message);
          this.runtime.tracer.event('retry.skipped', this.traceTags(role, model, tags), {
            level: 'WARNING',
            message,
            tags: [RETRY_SKIPPED_TAG],
          });
        },
      },
    );
  }

  /**
   * Embeddings of the `embedding` role. Never falls back to another provider: vectors of two
   * models are not comparable (ADR 0001, point 8). Use `collectionSuffix` to name collections.
   */
  getEmbeddings(tags: CallTags = {}): HoteliaEmbeddings {
    const resolved = this.setup.roles.embedding;
    assertRoleUsable(resolved);
    const model = resolved.primary;
    if (model === undefined) throw new LlmConfigError('role "embedding" has no model');
    const factory = model.provider.createEmbeddings;
    const create = (): Promise<Embeddings> => {
      if (factory === undefined) {
        return Promise.reject(new LlmConfigError(`${model.spec} has no embeddings model`));
      }
      let created = this.embeddingModels.get(model.spec);
      if (created === undefined) {
        created = factory(model.model, this.context);
        this.embeddingModels.set(model.spec, created);
      }
      return created;
    };
    return new HoteliaEmbeddings(model.spec, model.model, async (kind, texts) => {
      const key = recordingKey({ kind, model: model.spec, texts });
      return this.runtime.recorder.wrap(
        'embedding',
        key,
        jsonCodec(vectorsSchema),
        `embedding ${kind} (${model.spec})`,
        async () => {
          const tokens = texts.reduce((sum, t) => sum + estimateTokens(t), 0);
          const value = await this.runtime.tracer.observe(
            'embedding',
            this.traceTags('embedding', model, tags),
            { kind, count: texts.length },
            () =>
              this.directCall('embedding', model, tags, tokens, undefined, async () => {
                const inner = await create();
                if (kind === 'query') return [await inner.embedQuery(texts[0] ?? '')];
                return inner.embedDocuments(texts);
              }),
            (vectors) => ({ count: vectors.length, dimensions: vectors[0]?.length }),
          );
          return { value, meta: { model: model.spec } };
        },
      );
    });
  }

  /** Reranker of the `rerank` role: an LLM (one structured request), `none`, or `local` (planned). */
  getReranker(tags: CallTags = {}): Reranker {
    const resolved = this.setup.roles.rerank;
    assertRoleUsable(resolved);
    if (resolved.mode === 'none') {
      return {
        spec: 'none',
        rerank: (_query, passages, options) =>
          Promise.resolve(passages.slice(0, options?.topN ?? passages.length)),
      };
    }
    const chat = this.getChatModel('rerank', tags);
    return {
      spec: chat.spec,
      rerank: async <P extends Passage>(
        query: string,
        passages: readonly P[],
        options?: RerankOptions,
      ): Promise<P[]> => {
        if (passages.length === 0) return [];
        const topN = options?.topN ?? passages.length;
        const list = passages
          .map(
            (p) =>
              `<passage id="${escapeMarkup(p.id)}">\n${escapeMarkup(p.text.slice(0, MAX_PASSAGE_CHARS))}\n</passage>`,
          )
          .join('\n');
        let rankedIds: readonly string[];
        try {
          const result = await invokeStructured(
            chat,
            rerankSchema,
            [
              new SystemMessage(loadPrompt('rerank.system.v1')),
              new HumanMessage(renderPrompt('rerank.user.v1', { query, passages: list })),
            ],
            { name: 'ranked_passages' },
          );
          rankedIds = result.ids;
        } catch (error) {
          // A missing recording is a test/demo setup error, never a provider failure: keep it loud.
          if (error instanceof ReplayMissError) throw error;
          this.rerankFailed(chat.spec, tags, error);
          return passages.slice(0, topN);
        }
        return mergeRanking(passages, rankedIds).slice(0, topN);
      },
    };
  }

  /** Reranking is an optimisation: on failure the RAG keeps the retrieval order (warned, traced). */
  private rerankFailed(spec: string, tags: CallTags, error: unknown): void {
    const message = `rerank failed with ${spec}, keeping the retrieval order: ${errorMessage(error)}`;
    this.runtime.logger.warn(message);
    const primary = this.setup.roles.rerank.primary;
    if (primary === undefined) return;
    this.runtime.tracer.event('rerank.failed', this.traceTags('rerank', primary, tags), {
      level: 'WARNING',
      message,
      tags: ['rerank:degraded'],
    });
  }

  /** Transcriber of the `stt` role (no fallback). */
  getTranscriber(tags: CallTags = {}): Transcriber {
    const resolved = this.setup.roles.stt;
    assertRoleUsable(resolved);
    const model = resolved.primary;
    if (model === undefined) throw new LlmConfigError('role "stt" has no model');
    const factory = model.provider.createTranscriber;
    if (factory === undefined) throw new LlmConfigError(`${model.spec} cannot transcribe audio`);
    let raw: RawTranscriber | undefined;
    return {
      spec: model.spec,
      transcribe: (audio, options = {}) => {
        const key = recordingKey({
          model: model.spec,
          audio: sha256(audio.data),
          language: options.language,
        });
        return this.runtime.recorder.wrap(
          'stt',
          key,
          jsonCodec(transcriptionSchema),
          `transcription (${model.spec})`,
          async () => {
            raw ??= factory(model.model, this.context);
            const transcriber = raw;
            const value = await this.runtime.tracer.observe(
              'generation',
              this.traceTags('stt', model, tags),
              { bytes: audio.data.length, language: options.language },
              () =>
                this.directCall('stt', model, tags, 0, options.signal, (signal) =>
                  transcriber.transcribe(audio, { ...options, signal }),
                ),
              (t) => t.text,
            );
            return { value, meta: { model: model.spec } };
          },
        );
      },
    };
  }

  /** Remaining quota of a model, with its source (llm:check, Models screen). */
  async quotaStatus(model: ResolvedModel): Promise<QuotaStatus> {
    const scope = this.scopeOf(model);
    const usage = await this.limiter.usage(scope);
    const store = this.limiter.store;
    const counter: QuotaSourceLabel =
      store.backend === 'redis' ? 'local counter (redis)' : 'local counter (memory)';
    if (model.provider.quotaSource === 'headers') {
      const snapshot = this.headerQuotas.get(`${model.provider.id}:${model.model}`);
      if (snapshot !== undefined) {
        return { source: 'headers', entries: snapshot.entries, usedToday: usage.requestsToday };
      }
    }
    if (model.provider.quotaSource === 'none') {
      return { source: 'none', entries: [], usedToday: usage.requestsToday };
    }
    const rpd = scope.limits.rpd;
    // No daily limit known (e.g. Mistral before its first response): show the local count only.
    if (rpd === undefined) return { source: counter, entries: [], usedToday: usage.requestsToday };
    return {
      source: counter,
      entries: [
        { label: 'requests/day', remaining: Math.max(0, rpd - usage.requestsToday), limit: rpd },
      ],
      usedToday: usage.requestsToday,
    };
  }

  async close(): Promise<void> {
    await this.limiter.store.close();
  }
}

/**
 * LangChain Embeddings of the `embedding` role, with rate limiting, retry, record/replay and
 * tracing. `spec` and `collectionSuffix` identify the model (Qdrant collection names).
 */
export class HoteliaEmbeddings extends Embeddings {
  constructor(
    readonly spec: string,
    readonly model: string,
    private readonly embed: (kind: 'documents' | 'query', texts: string[]) => Promise<number[][]>,
  ) {
    super({});
  }

  /** e.g. "mistral-embed" → collection `standards__mistral-embed`. */
  get collectionSuffix(): string {
    return this.model.replace(/[^a-zA-Z0-9_-]+/g, '-');
  }

  embedDocuments(documents: string[]): Promise<number[][]> {
    if (documents.length === 0) return Promise.resolve([]);
    return this.embed('documents', documents);
  }

  async embedQuery(document: string): Promise<number[]> {
    const [vector] = await this.embed('query', [document]);
    if (vector === undefined) throw new Error('The embeddings provider returned no vector');
    return vector;
  }
}

export function createLlmClient(options: LlmClientOptions = {}): LlmClient {
  return new LlmClient(options);
}

// ---------------------------------------------------------------------------------------------
// Default client (process.env)
// ---------------------------------------------------------------------------------------------

let defaultClient: LlmClient | undefined;

export function getLlmClient(): LlmClient {
  defaultClient ??= new LlmClient();
  return defaultClient;
}

/** Drops the default client (tests, or after changing process.env). */
export async function resetLlmClient(): Promise<void> {
  const client = defaultClient;
  defaultClient = undefined;
  await client?.close();
}

export function getChatModel(role: ChatRole, tags?: CallTags): HoteliaChatModel {
  return getLlmClient().getChatModel(role, tags);
}

export function getStructuredModel<S extends z.ZodType>(
  role: ChatRole,
  schema: S,
  options?: StructuredOptions & CallTags,
): Runnable<BaseLanguageModelInput, z.output<S>> {
  return getLlmClient().getStructuredModel(role, schema, options);
}

export function getEmbeddings(tags?: CallTags): HoteliaEmbeddings {
  return getLlmClient().getEmbeddings(tags);
}

export function getReranker(tags?: CallTags): Reranker {
  return getLlmClient().getReranker(tags);
}

export function getTranscriber(tags?: CallTags): Transcriber {
  return getLlmClient().getTranscriber(tags);
}
