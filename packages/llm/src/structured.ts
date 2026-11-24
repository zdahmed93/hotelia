import type { BaseLanguageModelInput } from '@langchain/core/language_models/base';
import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import {
  HumanMessage,
  SystemMessage,
  coerceMessageLikeToMessage,
  type BaseMessage,
} from '@langchain/core/messages';
import { RunnableLambda, type Runnable, type RunnableConfig } from '@langchain/core/runnables';
import { toJsonSchema } from '@langchain/core/utils/json_schema';
import { z } from 'zod';
import { StructuredOutputError } from './errors.js';
import { renderPrompt } from './prompts.js';

/**
 * Structured output identical across providers: the Zod schema becomes ONE tool that the model
 * is forced to call (`tool_choice: "any"`, understood by Mistral, Groq, Gemini, OpenAI-compatible
 * APIs and Bedrock); its arguments are validated with Zod. Models that ignore tool_choice may
 * answer with JSON text instead, which is accepted too.
 *
 * Models WITHOUT tool calling (e.g. vision-only Ollama models such as llava, which reject any bound
 * tool) get the JSON Schema in the system prompt instead (prompts/structured-json.v1.md) and their
 * JSON text answer goes through the same parsing and Zod validation.
 *
 * Anything that does not match the schema raises StructuredOutputError: no unchecked object ever
 * leaves here.
 *
 * Prefer this over LangChain's per-provider `withStructuredOutput`, whose behaviour (JSON mode,
 * native schema, tool calling) and failure modes differ per integration.
 */

export interface StructuredOptions {
  /** Tool name shown to the model (letters, digits, underscores). */
  name?: string;
  description?: string;
}

const DEFAULT_NAME = 'structured_output';
const DEFAULT_DESCRIPTION = 'Return the answer in this format.';

/**
 * Implemented by models that know whether every model behind them supports tool calling
 * (HoteliaChatModel: every model of the role's chain). Other models are assumed to support it
 * when they implement bindTools.
 */
export interface ToolCallingAware {
  readonly supportsToolCalling: boolean;
}

function usesToolCalling(model: BaseChatModel): boolean {
  if (model.bindTools === undefined) return false;
  const aware = model as Partial<ToolCallingAware>;
  return aware.supportsToolCalling !== false;
}

function toMessages(input: BaseLanguageModelInput): BaseMessage[] {
  if (typeof input === 'string') return [new HumanMessage(input)];
  if (Array.isArray(input)) return input.map(coerceMessageLikeToMessage);
  return input.toChatMessages();
}

/** Adds `instructions` to the leading system message (providers want a single one, first). */
export function withSystemInstructions(
  messages: readonly BaseMessage[],
  instructions: string,
): BaseMessage[] {
  const [first, ...rest] = messages;
  if (first?.type !== 'system') return [new SystemMessage(instructions), ...messages];
  const content = first.content;
  const merged =
    typeof content === 'string'
      ? new SystemMessage(content === '' ? instructions : `${content}\n\n${instructions}`)
      : new SystemMessage({ content: [...content, { type: 'text', text: instructions }] });
  return [merged, ...rest];
}

function jsonInstructions(schema: z.ZodType, name: string, description: string): string {
  // The model's JSON is the schema's INPUT (before transforms); unrepresentable parts stay open.
  const jsonSchema = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' });
  return renderPrompt('structured-json.v1', {
    name,
    description,
    schema: JSON.stringify(jsonSchema),
  });
}

function stripFences(text: string): string {
  const fenced = /^\s*```(?:json)?\s*([\s\S]*?)\s*```\s*$/i.exec(text);
  return (fenced?.[1] ?? text).trim();
}

function rawArguments(message: BaseMessage, name: string): unknown {
  const toolCalls =
    'tool_calls' in message && Array.isArray(message.tool_calls) ? message.tool_calls : [];
  const call =
    toolCalls.find((c: { name: string }) => c.name === name) ?? (toolCalls[0] as unknown);
  if (call !== undefined && call !== null && typeof call === 'object' && 'args' in call) {
    return call.args;
  }
  const text = stripFences(message.text);
  if (text === '') {
    throw new StructuredOutputError(
      `Structured output "${name}": the model returned neither a tool call nor JSON`,
      message.content,
      [],
    );
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new StructuredOutputError(
      `Structured output "${name}": the model answered with text instead of JSON: ${text.slice(0, 200)}`,
      text,
      [],
    );
  }
}

/** Extracts and validates the structured answer of `message` against `schema`. */
export function parseStructured<S extends z.ZodType>(
  schema: S,
  message: BaseMessage,
  name: string = DEFAULT_NAME,
): z.output<S> {
  const raw = rawArguments(message, name);
  const result = schema.safeParse(raw);
  if (!result.success) {
    const issues = result.error.issues.map(
      (issue) => `${issue.path.map(String).join('.') || '(root)'}: ${issue.message}`,
    );
    throw new StructuredOutputError(
      `Structured output "${name}" does not match the schema: ${issues.join('; ')}`,
      raw,
      issues,
    );
  }
  return result.data;
}

/** Model call that returns the raw message, shaped for structured output (tool or JSON prompt). */
function structuredCall(
  model: BaseChatModel,
  schema: z.ZodType,
  options: StructuredOptions,
): Runnable<BaseLanguageModelInput, BaseMessage> {
  const name = options.name ?? DEFAULT_NAME;
  const description = options.description ?? schema.description ?? DEFAULT_DESCRIPTION;
  if (usesToolCalling(model) && model.bindTools !== undefined) {
    const tool = {
      type: 'function' as const,
      function: { name, description, parameters: toJsonSchema(schema) },
    };
    return model.bindTools([tool], { tool_choice: 'any' });
  }
  const instructions = jsonInstructions(schema, name, description);
  return RunnableLambda.from((input: BaseLanguageModelInput) =>
    withSystemInstructions(toMessages(input), instructions),
  ).pipe(model);
}

/** Runnable: input messages → validated, typed object. */
export function withStructuredOutput<S extends z.ZodType>(
  model: BaseChatModel,
  schema: S,
  options: StructuredOptions = {},
): Runnable<BaseLanguageModelInput, z.output<S>> {
  const name = options.name ?? DEFAULT_NAME;
  return structuredCall(model, schema, options).pipe(
    RunnableLambda.from((message: BaseMessage) => parseStructured(schema, message, name)),
  );
}

/** Like withStructuredOutput, also returning the raw model message (LangChain `includeRaw`). */
export function withStructuredOutputAndRaw<S extends z.ZodType>(
  model: BaseChatModel,
  schema: S,
  options: StructuredOptions = {},
): Runnable<BaseLanguageModelInput, { raw: BaseMessage; parsed: z.output<S> }> {
  const name = options.name ?? DEFAULT_NAME;
  return structuredCall(model, schema, options).pipe(
    RunnableLambda.from((message: BaseMessage) => ({
      raw: message,
      parsed: parseStructured(schema, message, name),
    })),
  );
}

export async function invokeStructured<S extends z.ZodType>(
  model: BaseChatModel,
  schema: S,
  input: BaseLanguageModelInput,
  options: StructuredOptions = {},
  config?: RunnableConfig,
): Promise<z.output<S>> {
  return withStructuredOutput(model, schema, options).invoke(input, config);
}
