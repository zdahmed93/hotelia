import { createHash } from 'node:crypto';
import type { CallbackManagerForLLMRun } from '@langchain/core/callbacks/manager';
import { Embeddings } from '@langchain/core/embeddings';
import type { BaseLanguageModelInput } from '@langchain/core/language_models/base';
import {
  BaseChatModel,
  type BaseChatModelCallOptions,
  type BindToolsInput,
} from '@langchain/core/language_models/chat_models';
import { AIMessage, AIMessageChunk, type BaseMessage } from '@langchain/core/messages';
import { ChatGenerationChunk, type ChatResult } from '@langchain/core/outputs';
import type { Runnable } from '@langchain/core/runnables';
import { convertToOpenAITool } from '@langchain/core/utils/function_calling';
import { MULTIMODAL_CHAT, type Capabilities } from '../capabilities.js';
import type { ProviderId } from '../config.js';
import type { ProviderDefinition, QuotaSource, RawTranscriber } from '../provider.js';
import type { RateLimits } from '../ratelimit.js';

/**
 * Scripted provider for unit tests (ADR 0001, point 13): no network, deterministic.
 * `createFakeProvider()` can also impersonate another provider id (e.g. "mistral") so that tests
 * exercise the real profile chains, key checks and limits without any HTTP call.
 */

export interface FakeToolDefinition {
  name: string;
  description?: string;
  parameters?: unknown;
}

export interface FakeRequest {
  provider: string;
  model: string;
  messages: BaseMessage[];
  tools: FakeToolDefinition[];
  toolChoice: unknown;
}

/** Returns the answer (a string becomes an AIMessage) or throws to simulate a provider error. */
export type FakeResponder = (
  request: FakeRequest,
) => AIMessage | string | Promise<AIMessage | string>;

function lastHumanText(messages: readonly BaseMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i];
    if (message?.type === 'human') return message.text;
  }
  return '';
}

/**
 * Default behaviour: with bound tools, calls the forced tool (or the first one) with empty
 * arguments; otherwise echoes the last user message.
 */
export const defaultFakeResponder: FakeResponder = (request) => {
  const first = request.tools[0];
  if (first !== undefined) {
    const forced =
      typeof request.toolChoice === 'string' &&
      request.tools.some((t) => t.name === request.toolChoice)
        ? request.toolChoice
        : first.name;
    return new AIMessage({
      content: '',
      tool_calls: [{ id: 'call_fake_1', name: forced, args: {}, type: 'tool_call' }],
    });
  }
  return `fake:${request.model} reply to: ${lastHumanText(request.messages)}`;
};

interface FakeCallOptions extends BaseChatModelCallOptions {
  tools?: FakeToolDefinition[];
}

interface FakeChatModelFields {
  provider: string;
  model: string;
  responder: FakeResponder;
}

function toToolDefinition(tool: BindToolsInput): FakeToolDefinition {
  const converted = convertToOpenAITool(tool);
  return {
    name: converted.function.name,
    ...(converted.function.description ? { description: converted.function.description } : {}),
    parameters: converted.function.parameters,
  };
}

export class FakeChatModel extends BaseChatModel<FakeCallOptions> {
  readonly provider: string;
  readonly model: string;
  private readonly responder: FakeResponder;
  /** Number of calls received (tests assert that replay does not call the provider). */
  calls = 0;

  constructor(fields: FakeChatModelFields) {
    super({});
    this.provider = fields.provider;
    this.model = fields.model;
    this.responder = fields.responder;
  }

  static override lc_name(): string {
    return 'FakeChatModel';
  }

  _llmType(): string {
    return 'fake';
  }

  override bindTools(
    tools: BindToolsInput[],
    kwargs?: Partial<FakeCallOptions>,
  ): Runnable<BaseLanguageModelInput, AIMessageChunk, FakeCallOptions> {
    return this.withConfig({ ...kwargs, tools: tools.map(toToolDefinition) });
  }

  private async respond(
    messages: BaseMessage[],
    options: this['ParsedCallOptions'],
  ): Promise<AIMessage> {
    this.calls += 1;
    const answer = await this.responder({
      provider: this.provider,
      model: this.model,
      messages,
      tools: options.tools ?? [],
      toolChoice: options.tool_choice,
    });
    const message = typeof answer === 'string' ? new AIMessage(answer) : answer;
    message.response_metadata = { ...message.response_metadata, model_name: this.model };
    return message;
  }

  async _generate(
    messages: BaseMessage[],
    options: this['ParsedCallOptions'],
  ): Promise<ChatResult> {
    const message = await this.respond(messages, options);
    return { generations: [{ message, text: message.text }] };
  }

  override async *_streamResponseChunks(
    messages: BaseMessage[],
    options: this['ParsedCallOptions'],
    runManager?: CallbackManagerForLLMRun,
  ): AsyncGenerator<ChatGenerationChunk> {
    const message = await this.respond(messages, options);
    for (const chunk of messageToChunks(message)) {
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
  }
}

/**
 * Splits a complete AI message into stream chunks: text in word-sized pieces, tool calls in the
 * last chunk. Shared with replay mode (recording.ts).
 */
export function messageToChunks(message: AIMessage): AIMessageChunk[] {
  const chunks: AIMessageChunk[] = [];
  const content = message.content;
  if (typeof content === 'string') {
    for (const piece of content.match(/\S+\s*|\s+/g) ?? []) {
      chunks.push(new AIMessageChunk({ content: piece }));
    }
  } else if (content.length > 0) {
    chunks.push(new AIMessageChunk({ content }));
  }
  const toolCalls = message.tool_calls ?? [];
  chunks.push(
    new AIMessageChunk({
      content: '',
      tool_call_chunks: toolCalls.map((call, index) => ({
        type: 'tool_call_chunk' as const,
        name: call.name,
        args: JSON.stringify(call.args),
        index,
        ...(call.id === undefined ? {} : { id: call.id }),
      })),
      response_metadata: message.response_metadata,
      ...(message.usage_metadata ? { usage_metadata: message.usage_metadata } : {}),
    }),
  );
  return chunks;
}

/** Deterministic 8-dimension vector derived from a hash of the text. */
export function fakeEmbedding(text: string): number[] {
  const digest = createHash('sha256').update(text).digest();
  return Array.from({ length: 8 }, (_, i) => (digest[i] ?? 0) / 255);
}

export class FakeEmbeddings extends Embeddings {
  calls = 0;
  constructor() {
    super({});
  }
  embedDocuments(texts: string[]): Promise<number[][]> {
    this.calls += 1;
    return Promise.resolve(texts.map(fakeEmbedding));
  }
  embedQuery(text: string): Promise<number[]> {
    this.calls += 1;
    return Promise.resolve(fakeEmbedding(text));
  }
}

export interface FakeProviderOptions {
  id?: ProviderId;
  credentialHint?: string;
  /** Defaults to "always has credentials". */
  hasCredentials?: ProviderDefinition['hasCredentials'];
  capabilities?: Capabilities | ((model: string) => Capabilities);
  responder?: FakeResponder;
  limits?: RateLimits;
  limitScope?: ProviderDefinition['limitScope'];
  quotaSource?: QuotaSource;
  maxPromptTokens?: number;
  transcriber?: RawTranscriber;
  /** Receives every chat model created (to count calls). */
  onCreate?: (model: FakeChatModel) => void;
}

const FULL_FAKE: Capabilities = { ...MULTIMODAL_CHAT, embeddings: true, audio: true };

export function createFakeProvider(options: FakeProviderOptions = {}): ProviderDefinition {
  const id = options.id ?? 'fake';
  const capabilities = options.capabilities ?? FULL_FAKE;
  const transcriber: RawTranscriber = options.transcriber ?? {
    transcribe: (audio) =>
      Promise.resolve({ text: `fake transcript (${audio.data.length} bytes)` }),
  };
  const maxPromptTokens = options.maxPromptTokens;
  return {
    id,
    credentialHint: options.credentialHint,
    hasCredentials: options.hasCredentials ?? (() => true),
    capabilities: typeof capabilities === 'function' ? capabilities : () => capabilities,
    limits: () => options.limits ?? {},
    limitScope: options.limitScope ?? 'model',
    quotaSource: options.quotaSource ?? 'none',
    ...(maxPromptTokens === undefined ? {} : { maxPromptTokens: () => maxPromptTokens }),
    createChatModel: (model) => {
      const chat = new FakeChatModel({
        provider: id,
        model,
        responder: options.responder ?? defaultFakeResponder,
      });
      options.onCreate?.(chat);
      return Promise.resolve(chat);
    },
    createEmbeddings: () => Promise.resolve(new FakeEmbeddings()),
    createTranscriber: () => transcriber,
  };
}

export const fakeProvider: ProviderDefinition = createFakeProvider();
