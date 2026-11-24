import type { BaseLanguageModelInput } from '@langchain/core/language_models/base';
import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import type { BaseMessage } from '@langchain/core/messages';
import { RunnableLambda, type Runnable, type RunnableConfig } from '@langchain/core/runnables';
import { toJsonSchema } from '@langchain/core/utils/json_schema';
import type { z } from 'zod';
import { LlmConfigError, StructuredOutputError } from './errors.js';

/**
 * Structured output identical across providers: the Zod schema becomes ONE tool that the model
 * is forced to call (`tool_choice: "any"`, understood by Mistral, Groq, Gemini, OpenAI-compatible
 * APIs and Bedrock); its arguments are validated with Zod. Models that ignore tool_choice (e.g.
 * some Ollama models) may answer with JSON text instead, which is accepted too. Anything that
 * does not match the schema raises StructuredOutputError: no unchecked object ever leaves here.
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

/** Runnable: input messages → validated, typed object. */
export function withStructuredOutput<S extends z.ZodType>(
  model: BaseChatModel,
  schema: S,
  options: StructuredOptions = {},
): Runnable<BaseLanguageModelInput, z.output<S>> {
  const name = options.name ?? DEFAULT_NAME;
  if (model.bindTools === undefined) {
    throw new LlmConfigError(
      'This model does not support tool calling, needed for structured output',
    );
  }
  const tool = {
    type: 'function' as const,
    function: {
      name,
      description: options.description ?? schema.description ?? 'Return the answer in this format.',
      parameters: toJsonSchema(schema),
    },
  };
  const bound = model.bindTools([tool], { tool_choice: 'any' });
  return bound.pipe(
    RunnableLambda.from((message: BaseMessage) => parseStructured(schema, message, name)),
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
