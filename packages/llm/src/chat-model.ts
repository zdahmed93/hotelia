import type { CallbackManagerForLLMRun } from '@langchain/core/callbacks/manager';
import type {
  BaseLanguageModelInput,
  StructuredOutputMethodOptions,
} from '@langchain/core/language_models/base';
import {
  BaseChatModel,
  type BaseChatModelCallOptions,
  type BindToolsInput,
} from '@langchain/core/language_models/chat_models';
import { AIMessage, type AIMessageChunk, type BaseMessage } from '@langchain/core/messages';
import { ChatGenerationChunk, type ChatResult } from '@langchain/core/outputs';
import type { Runnable } from '@langchain/core/runnables';
import { convertToOpenAITool } from '@langchain/core/utils/function_calling';
import type { SerializableSchema } from '@langchain/core/utils/standard_schema';
import type { ZodV3Like, ZodV4Like } from '@langchain/core/utils/types';
import { z } from 'zod';
import type { ChatRole } from './capabilities.js';
import type { LlmConfig } from './config.js';
import { LlmConfigError, TokenBudgetError } from './errors.js';
import type { Logger } from './logger.js';
import { messageToChunks } from './providers/fake.js';
import {
  estimatePromptTokens,
  type Clock,
  type LimitScope,
  type RateLimiter,
} from './ratelimit.js';
import { aiMessageCodec, canonicalMessages, recordingKey, type Recorder } from './recording.js';
import {
  withStructuredOutput as structuredOutput,
  withStructuredOutputAndRaw,
  type ToolCallingAware,
} from './structured.js';
import {
  RETRY_SKIPPED_TAG,
  TimeoutError,
  describeError,
  isLongRateLimit,
  raceAbort,
  runChain,
  scarceDailyQuotaReason,
  timeoutSignal,
  withRetry,
  type FallbackEvent,
} from './resilience.js';
import type { TraceScope, TraceTags, Tracer } from './tracing.js';

/** Shared services of an LLM client. */
export interface Runtime {
  config: LlmConfig;
  limiter: RateLimiter;
  clock: Clock;
  logger: Logger;
  recorder: Recorder;
  tracer: Tracer;
  random: () => number;
  onFallback?: (event: FallbackEvent) => void;
}

/** Business tags of a call (ADR 0001, point 12): `feature:2.3`, `hotel:<id>`, cache hit/miss. */
export interface CallTags {
  feature?: string;
  hotel?: string;
  cache?: 'hit' | 'miss';
}

/** One model of a role's chain, created lazily (no SDK client until the first call). */
export interface ChatCandidate {
  spec: string;
  provider: string;
  model: string;
  /** Limiter scope, recomputed per call (limits learned from response headers). */
  scope: () => LimitScope;
  maxPromptTokens?: number;
  /** Capability of the model: without it, structured output goes through a JSON prompt. */
  toolCalling: boolean;
  create(): Promise<BaseChatModel>;
}

export interface HoteliaCallOptions extends BaseChatModelCallOptions {
  tools?: BindToolsInput[];
}

export interface HoteliaChatModelFields {
  role: ChatRole;
  candidates: ChatCandidate[];
  runtime: Runtime;
  tags?: CallTags;
}

/** Response metadata added to every answer, read by the control room (6.8) and llm:check. */
export interface AnswerInfo {
  provider: string;
  model: string;
  role: ChatRole;
  fallback: boolean;
  replayed: boolean;
}

export function answerInfo(message: BaseMessage): AnswerInfo | undefined {
  const metadata = message.response_metadata as Record<string, unknown> | undefined;
  const info = metadata?.hotelia;
  if (info === null || typeof info !== 'object') return undefined;
  return info as AnswerInfo;
}

function toolKey(tools: readonly BindToolsInput[] | undefined): unknown {
  if (tools === undefined || tools.length === 0) return undefined;
  return tools.map((tool) => {
    try {
      return convertToOpenAITool(tool);
    } catch {
      return tool;
    }
  });
}

/**
 * The chat model returned by getChatModel(role). It is a regular LangChain BaseChatModel (works
 * with bindTools, LangGraph, streamEvents) whose calls go through:
 * replay lookup → for each model of the chain: prompt budget → rate limiter → call with retry
 * and timeout (traced in Langfuse) → next model on failure → record.
 */
export class HoteliaChatModel
  extends BaseChatModel<HoteliaCallOptions>
  implements ToolCallingAware
{
  readonly role: ChatRole;
  readonly candidates: readonly ChatCandidate[];
  private readonly runtime: Runtime;
  private readonly callTags: CallTags;

  constructor(fields: HoteliaChatModelFields) {
    super({});
    this.role = fields.role;
    this.candidates = fields.candidates;
    this.runtime = fields.runtime;
    this.callTags = fields.tags ?? {};
  }

  static override lc_name(): string {
    return 'HoteliaChatModel';
  }

  _llmType(): string {
    return 'hotelia';
  }

  /** Primary "provider:model" of the role. */
  get spec(): string {
    return this.candidates[0]?.spec ?? 'none';
  }

  override bindTools(
    tools: BindToolsInput[],
    kwargs?: Partial<HoteliaCallOptions>,
  ): Runnable<BaseLanguageModelInput, AIMessageChunk, HoteliaCallOptions> {
    return this.withConfig({ ...kwargs, tools });
  }

  /** True when every model of the chain supports tool calling (structured.ts picks its path). */
  get supportsToolCalling(): boolean {
    return this.candidates.every((candidate) => candidate.toolCalling);
  }

  /*
   * LangChain's withStructuredOutput, routed to the provider-uniform helper (structured.ts) so
   * that `getChatModel(role).withStructuredOutput(schema)` behaves like getStructuredModel():
   * one forced tool (or a JSON prompt), Zod validation, StructuredOutputError. Only Zod schemas
   * are accepted (Zod at every boundary); `name` and `includeRaw` are honoured, `method` and
   * `strict` are ignored. The overloads mirror BaseChatModel's, `any` included.
   */
  /* eslint-disable @typescript-eslint/no-explicit-any -- signatures copied from BaseChatModel */
  override withStructuredOutput<RunOutput extends Record<string, any> = Record<string, any>>(
    outputSchema: SerializableSchema<RunOutput>,
    config?: StructuredOutputMethodOptions<false>,
  ): Runnable<BaseLanguageModelInput, RunOutput>;
  override withStructuredOutput<RunOutput extends Record<string, any> = Record<string, any>>(
    outputSchema: SerializableSchema<RunOutput>,
    config?: StructuredOutputMethodOptions<true>,
  ): Runnable<BaseLanguageModelInput, { raw: BaseMessage; parsed: RunOutput }>;
  override withStructuredOutput<RunOutput extends Record<string, any> = Record<string, any>>(
    outputSchema: ZodV4Like<RunOutput> | Record<string, any>,
    config?: StructuredOutputMethodOptions<false>,
  ): Runnable<BaseLanguageModelInput, RunOutput>;
  override withStructuredOutput<RunOutput extends Record<string, any> = Record<string, any>>(
    outputSchema: ZodV4Like<RunOutput> | Record<string, any>,
    config?: StructuredOutputMethodOptions<true>,
  ): Runnable<BaseLanguageModelInput, { raw: BaseMessage; parsed: RunOutput }>;
  override withStructuredOutput<RunOutput extends Record<string, any> = Record<string, any>>(
    outputSchema: ZodV3Like<RunOutput> | Record<string, any>,
    config?: StructuredOutputMethodOptions<false>,
  ): Runnable<BaseLanguageModelInput, RunOutput>;
  override withStructuredOutput<RunOutput extends Record<string, any> = Record<string, any>>(
    outputSchema: ZodV3Like<RunOutput> | Record<string, any>,
    config?: StructuredOutputMethodOptions<true>,
  ): Runnable<BaseLanguageModelInput, { raw: BaseMessage; parsed: RunOutput }>;
  override withStructuredOutput<RunOutput extends Record<string, any> = Record<string, any>>(
    outputSchema: unknown,
    config?: StructuredOutputMethodOptions<boolean>,
  ):
    | Runnable<BaseLanguageModelInput, RunOutput>
    | Runnable<BaseLanguageModelInput, { raw: BaseMessage; parsed: RunOutput }> {
    /* eslint-enable @typescript-eslint/no-explicit-any */
    if (!(outputSchema instanceof z.ZodType)) {
      throw new LlmConfigError(
        `role "${this.role}": withStructuredOutput needs a Zod schema (Zod validates every LLM output)`,
      );
    }
    const options = config?.name === undefined ? {} : { name: config.name };
    // The overloads tie RunOutput to the schema's output type; the runtime value is Zod-validated.
    if (config?.includeRaw === true) {
      return withStructuredOutputAndRaw(this, outputSchema, options) as Runnable<
        BaseLanguageModelInput,
        { raw: BaseMessage; parsed: RunOutput }
      >;
    }
    return structuredOutput(this, outputSchema, options) as Runnable<
      BaseLanguageModelInput,
      RunOutput
    >;
  }

  /** Same model with other business tags (feature, hotel, cache). */
  withTags(tags: CallTags): HoteliaChatModel {
    return new HoteliaChatModel({
      role: this.role,
      candidates: [...this.candidates],
      runtime: this.runtime,
      tags: { ...this.callTags, ...tags },
    });
  }

  private requestKey(messages: BaseMessage[], options: this['ParsedCallOptions']): string {
    return recordingKey({
      role: this.role,
      model: this.spec,
      messages: canonicalMessages(messages),
      tools: toolKey(options.tools),
      toolChoice: options.tool_choice,
      stop: options.stop,
    });
  }

  private async bound(
    candidate: ChatCandidate,
    options: this['ParsedCallOptions'],
  ): Promise<Runnable<BaseLanguageModelInput, AIMessageChunk>> {
    const inner = await candidate.create();
    if (options.tools === undefined || options.tools.length === 0) return inner;
    if (inner.bindTools === undefined) {
      throw new LlmConfigError(`${candidate.spec} does not support tool calling`);
    }
    return inner.bindTools(
      options.tools,
      options.tool_choice === undefined ? {} : { tool_choice: options.tool_choice },
    );
  }

  private traceScope(candidate: ChatCandidate, index: number): TraceScope {
    return this.runtime.tracer.scope(this.traceTags(candidate, index));
  }

  private traceTags(candidate: ChatCandidate, index: number): TraceTags {
    const primary = this.candidates[0];
    return {
      provider: candidate.provider,
      model: candidate.model,
      role: this.role,
      profile: this.runtime.config.LLM_PROFILE,
      cache: this.callTags.cache ?? 'miss',
      fallback: index > 0,
      ...(this.callTags.feature === undefined ? {} : { feature: this.callTags.feature }),
      ...(this.callTags.hotel === undefined ? {} : { hotel: this.callTags.hotel }),
      ...(index > 0 && primary !== undefined ? { fallbackFrom: primary.spec } : {}),
    };
  }

  /** Budget check, then retry(limiter + call). */
  private async attempt<T>(
    candidate: ChatCandidate,
    index: number,
    tokens: number,
    signal: AbortSignal | undefined,
    call: (timeout: AbortSignal) => Promise<T>,
  ): Promise<T> {
    if (candidate.maxPromptTokens !== undefined && tokens > candidate.maxPromptTokens) {
      throw new TokenBudgetError(
        `prompt estimate ${tokens} tokens exceeds the ${candidate.maxPromptTokens}-token budget`,
      );
    }
    const { limiter, clock, config, random, logger } = this.runtime;
    return withRetry(
      async () => {
        const scope = candidate.scope();
        await limiter.acquire(scope, tokens, signal);
        const timer = timeoutSignal(config.LLM_TIMEOUT_MS, signal);
        try {
          return await raceAbort(call(timer.signal), timer.signal);
        } catch (error) {
          if (isLongRateLimit(error)) limiter.markExhausted(scope.key);
          if (timer.timedOut()) {
            throw new TimeoutError(`${candidate.spec} timed out after ${config.LLM_TIMEOUT_MS} ms`);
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
            `role ${this.role}: ${candidate.spec} retry ${attempt}/${config.LLM_MAX_RETRIES} in ${delayMs} ms after ${describeError(error)}`,
          ),
        noTransientRetry: () => scarceDailyQuotaReason(candidate.scope().limits),
        onNoRetry: ({ error, reason }) => {
          const message = `role ${this.role}: ${candidate.spec} not retried after ${describeError(error)} (${reason})`;
          logger.warn(message);
          this.runtime.tracer.event('retry.skipped', this.traceTags(candidate, index), {
            level: 'WARNING',
            message,
            tags: [RETRY_SKIPPED_TAG],
          });
        },
      },
    );
  }

  private annotate(message: AIMessage | AIMessageChunk, info: AnswerInfo): void {
    message.response_metadata = { ...message.response_metadata, hotelia: info };
  }

  private async invokeChain(
    messages: BaseMessage[],
    options: this['ParsedCallOptions'],
  ): Promise<AIMessage> {
    const tokens = estimatePromptTokens(messages, toolKey(options.tools));
    const result = await runChain(
      this.candidates,
      (candidate, index) =>
        this.attempt(candidate, index, tokens, options.signal, async (signal) => {
          const runnable = await this.bound(candidate, options);
          const scope = this.traceScope(candidate, index);
          return scope.run(() =>
            runnable.invoke(messages, {
              signal,
              callbacks: scope.callbacks,
              ...(options.stop ? { stop: options.stop } : {}),
            }),
          );
        }),
      this.chainOptions(),
    );
    const message = toAIMessage(result.value);
    this.annotate(message, {
      provider: result.candidate.provider,
      model: result.candidate.model,
      role: this.role,
      fallback: result.index > 0,
      replayed: false,
    });
    return message;
  }

  private chainOptions(): Parameters<typeof runChain>[2] {
    return {
      role: this.role,
      logger: this.runtime.logger,
      ...(this.runtime.onFallback ? { onFallback: this.runtime.onFallback } : {}),
    };
  }

  async _generate(
    messages: BaseMessage[],
    options: this['ParsedCallOptions'],
  ): Promise<ChatResult> {
    const key = this.requestKey(messages, options);
    const message = await this.runtime.recorder.wrap(
      this.role,
      key,
      aiMessageCodec,
      `role "${this.role}" (${this.spec})`,
      async () => {
        const value = await this.invokeChain(messages, options);
        return { value, meta: { requested: this.spec, answeredBy: answerInfo(value) } };
      },
    );
    if (this.runtime.recorder.mode === 'replay') this.markReplayed(message);
    return { generations: [{ message, text: message.text }] };
  }

  private markReplayed(message: AIMessage | AIMessageChunk): void {
    const info = answerInfo(message);
    if (info !== undefined) this.annotate(message, { ...info, replayed: true });
  }

  override async *_streamResponseChunks(
    messages: BaseMessage[],
    options: this['ParsedCallOptions'],
    runManager?: CallbackManagerForLLMRun,
  ): AsyncGenerator<ChatGenerationChunk> {
    const key = this.requestKey(messages, options);
    const { recorder } = this.runtime;
    const replayed = await recorder.replay(
      this.role,
      key,
      aiMessageCodec,
      `role "${this.role}" (${this.spec})`,
    );
    const source =
      replayed === undefined ? this.streamChain(messages, options) : replayChunks(replayed);
    let full: AIMessageChunk | undefined;
    for await (const chunk of source) {
      if (replayed !== undefined) this.markReplayed(chunk);
      full = full === undefined ? chunk : full.concat(chunk);
      const generation = new ChatGenerationChunk({ message: chunk, text: chunk.text });
      yield generation;
      await runManager?.handleLLMNewToken(
        generation.text,
        undefined,
        undefined,
        undefined,
        undefined,
        {
          chunk: generation,
        },
      );
    }
    if (replayed === undefined && full !== undefined) {
      const message = toAIMessage(full);
      await recorder.record(this.role, key, aiMessageCodec, message, {
        requested: this.spec,
        answeredBy: answerInfo(message),
        streamed: true,
      });
    }
  }

  /**
   * Streams from the first model of the chain that produces a first chunk. A failure after the
   * first chunk is rethrown (a half-streamed answer cannot be replaced transparently).
   */
  private async *streamChain(
    messages: BaseMessage[],
    options: this['ParsedCallOptions'],
  ): AsyncGenerator<AIMessageChunk> {
    const tokens = estimatePromptTokens(messages, toolKey(options.tools));
    const { config } = this.runtime;
    const started = await runChain(
      this.candidates,
      (candidate, index) =>
        this.attempt(candidate, index, tokens, options.signal, async () => {
          // The timeout covers the whole stream, so it is armed here and cleared at the end.
          const timer = timeoutSignal(config.LLM_TIMEOUT_MS, options.signal);
          try {
            const runnable = await this.bound(candidate, options);
            const scope = this.traceScope(candidate, index);
            const stream = await raceAbort(
              scope.run(() =>
                runnable.stream(messages, {
                  signal: timer.signal,
                  callbacks: scope.callbacks,
                  ...(options.stop ? { stop: options.stop } : {}),
                }),
              ),
              timer.signal,
            );
            const iterator = stream[Symbol.asyncIterator]();
            const first = await raceAbort(
              scope.run(() => iterator.next()),
              timer.signal,
            );
            return { iterator, first, scope, timer };
          } catch (error) {
            timer.clear();
            if (timer.timedOut()) {
              throw new TimeoutError(
                `${candidate.spec} timed out after ${config.LLM_TIMEOUT_MS} ms`,
              );
            }
            throw error;
          }
        }),
      this.chainOptions(),
    );
    const { iterator, scope, timer } = started.value;
    const info: AnswerInfo = {
      provider: started.candidate.provider,
      model: started.candidate.model,
      role: this.role,
      fallback: started.index > 0,
      replayed: false,
    };
    try {
      let next = started.value.first;
      while (next.done !== true) {
        this.annotate(next.value, info);
        yield next.value;
        next = await raceAbort(
          scope.run(() => iterator.next()),
          timer.signal,
        );
      }
    } catch (error) {
      if (timer.timedOut()) {
        throw new TimeoutError(
          `${started.candidate.spec} timed out after ${config.LLM_TIMEOUT_MS} ms`,
        );
      }
      throw error;
    } finally {
      timer.clear();
      // Early stop by the consumer (break, SSE disconnect) or an error: close the provider stream
      // so that its HTTP response is aborted instead of being read to the end (free quota).
      try {
        await iterator.return?.();
      } catch {
        // The stream is being abandoned: a failure while closing it changes nothing.
      }
    }
  }
}

async function* replayChunks(message: AIMessage): AsyncGenerator<AIMessageChunk> {
  for (const chunk of messageToChunks(message)) {
    await Promise.resolve();
    yield chunk;
  }
}

/** Plain AIMessage from a message or an aggregated chunk (message classes match by type tag). */
function toAIMessage(message: AIMessage | AIMessageChunk): AIMessage {
  return new AIMessage({
    content: message.content,
    tool_calls: message.tool_calls ?? [],
    invalid_tool_calls: message.invalid_tool_calls ?? [],
    response_metadata: message.response_metadata,
    additional_kwargs: message.additional_kwargs,
    ...(message.id === undefined ? {} : { id: message.id }),
    ...(message.usage_metadata ? { usage_metadata: message.usage_metadata } : {}),
  });
}
