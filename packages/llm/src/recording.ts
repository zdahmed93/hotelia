import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AIMessage, type BaseMessage } from '@langchain/core/messages';
import { z } from 'zod';
import type { RecordMode } from './config.js';
import { ReplayMissError } from './errors.js';
import type { Logger } from './logger.js';

/**
 * LLM_RECORD_MODE (ADR 0001, point 7): `record` stores real answers on disk, `replay` serves them
 * without any network call (CI, e2e tests, offline demos). A replay miss is an explicit error,
 * never a silent network call.
 *
 * Key = sha256 of the canonical request: kind (role), requested provider:model (the role's
 * primary, so that replay does not depend on which fallback answered), messages, tools, tool
 * choice / structured schema. Files: <LLM_RECORDINGS_DIR>/<kind>/<key>.json; a relative
 * directory is resolved from the repository root, not from the current working directory.
 */

/** Stable JSON: object keys sorted, undefined dropped. */
export function stableStringify(value: unknown): string {
  return JSON.stringify(sortKeys(value));
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return Object.fromEntries(entries.map(([k, v]) => [k, sortKeys(v)]));
  }
  return value;
}

export function sha256(data: string | Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}

export function recordingKey(parts: unknown): string {
  return sha256(stableStringify(parts));
}

/** Canonical form of the input messages for hashing (no random ids, no provider metadata). */
export function canonicalMessages(messages: readonly BaseMessage[]): unknown[] {
  return messages.map((message) => ({
    type: message.type,
    content: message.content,
    name: message.name,
    tool_calls:
      'tool_calls' in message && Array.isArray(message.tool_calls)
        ? message.tool_calls.map((call: { name: string; args: unknown; id?: string }) => ({
            name: call.name,
            args: call.args,
            id: call.id,
          }))
        : undefined,
    tool_call_id: 'tool_call_id' in message ? message.tool_call_id : undefined,
  }));
}

// ---------------------------------------------------------------------------------------------
// AI message (de)serialization
// ---------------------------------------------------------------------------------------------

const storedMessageSchema = z.object({
  content: z.union([z.string(), z.array(z.unknown())]),
  tool_calls: z
    .array(
      z.object({
        name: z.string(),
        args: z.record(z.string(), z.unknown()),
        id: z.string().optional(),
      }),
    )
    .default([]),
  usage_metadata: z
    .object({ input_tokens: z.number(), output_tokens: z.number(), total_tokens: z.number() })
    .optional(),
  response_metadata: z.record(z.string(), z.unknown()).default({}),
});
type StoredMessage = z.infer<typeof storedMessageSchema>;

export function serializeAIMessage(message: AIMessage): StoredMessage {
  const usage = message.usage_metadata;
  return {
    content: message.content as StoredMessage['content'],
    tool_calls: (message.tool_calls ?? []).map((call) => ({
      name: call.name,
      args: call.args,
      ...(call.id === undefined ? {} : { id: call.id }),
    })),
    ...(usage
      ? {
          usage_metadata: {
            input_tokens: usage.input_tokens,
            output_tokens: usage.output_tokens,
            total_tokens: usage.total_tokens,
          },
        }
      : {}),
    response_metadata: JSON.parse(JSON.stringify(message.response_metadata ?? {})) as Record<
      string,
      unknown
    >,
  };
}

export function deserializeAIMessage(stored: StoredMessage): AIMessage {
  return new AIMessage({
    content: stored.content as AIMessage['content'],
    tool_calls: stored.tool_calls.map((call) => ({
      name: call.name,
      args: call.args,
      type: 'tool_call' as const,
      ...(call.id === undefined ? {} : { id: call.id }),
    })),
    response_metadata: stored.response_metadata,
    ...(stored.usage_metadata ? { usage_metadata: stored.usage_metadata } : {}),
  });
}

export const aiMessageCodec = {
  schema: storedMessageSchema,
  encode: serializeAIMessage,
  decode: deserializeAIMessage,
};

// ---------------------------------------------------------------------------------------------
// Recorder
// ---------------------------------------------------------------------------------------------

/** Repository root: the closest parent of this package containing pnpm-workspace.yaml. */
export function findRepoRoot(start: string = path.dirname(fileURLToPath(import.meta.url))): string {
  let dir = start;
  for (;;) {
    if (existsSync(path.join(dir, 'pnpm-workspace.yaml'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return start;
    dir = parent;
  }
}

export function resolveRecordingsDir(dir: string): string {
  return path.isAbsolute(dir) ? dir : path.join(findRepoRoot(), dir);
}

const fileSchema = z.object({
  version: z.literal(1),
  key: z.string(),
  kind: z.string(),
  createdAt: z.string(),
  meta: z.record(z.string(), z.unknown()).default({}),
  value: z.unknown(),
});

export interface Codec<T, S> {
  schema: z.ZodType<S>;
  encode(value: T): S;
  decode(stored: S): T;
}

export function jsonCodec<T>(schema: z.ZodType<T>): Codec<T, T> {
  return { schema, encode: (value) => value, decode: (stored) => stored };
}

export class Recorder {
  readonly dir: string;

  constructor(
    readonly mode: RecordMode,
    dir: string,
    private readonly logger: Logger,
  ) {
    this.dir = resolveRecordingsDir(dir);
  }

  private file(kind: string, key: string): string {
    return path.join(this.dir, kind.replace(/[^a-z0-9_-]/gi, '_'), `${key}.json`);
  }

  async load<T, S>(kind: string, key: string, codec: Codec<T, S>): Promise<T | undefined> {
    let raw: string;
    try {
      raw = await readFile(this.file(kind, key), 'utf8');
    } catch {
      return undefined;
    }
    const file = fileSchema.parse(JSON.parse(raw));
    return codec.decode(codec.schema.parse(file.value));
  }

  async save<T, S>(
    kind: string,
    key: string,
    codec: Codec<T, S>,
    value: T,
    meta: Record<string, unknown> = {},
  ): Promise<void> {
    const target = this.file(kind, key);
    await mkdir(path.dirname(target), { recursive: true });
    const body = {
      version: 1,
      key,
      kind,
      createdAt: new Date().toISOString(),
      meta,
      value: codec.encode(value),
    };
    const temporary = `${target}.${process.pid}.tmp`;
    await writeFile(temporary, `${JSON.stringify(body, null, 2)}\n`, 'utf8');
    await rename(temporary, target);
  }

  /** Replay: recorded value or ReplayMissError. Undefined in the other modes. */
  async replay<T, S>(
    kind: string,
    key: string,
    codec: Codec<T, S>,
    what: string,
  ): Promise<T | undefined> {
    if (this.mode !== 'replay') return undefined;
    const value = await this.load(kind, key, codec);
    if (value === undefined) {
      throw new ReplayMissError(
        `LLM_RECORD_MODE=replay: no recording for ${what} (key ${key.slice(0, 12)}… in ${this.dir}). Record it first with LLM_RECORD_MODE=record.`,
      );
    }
    return value;
  }

  /** Record mode: stores the value. No-op in the other modes. */
  async record<T, S>(
    kind: string,
    key: string,
    codec: Codec<T, S>,
    value: T,
    meta: Record<string, unknown>,
  ): Promise<void> {
    if (this.mode !== 'record') return;
    try {
      await this.save(kind, key, codec, value, meta);
    } catch (error) {
      this.logger.warn(`could not save recording ${kind}/${key}: ${String(error)}`);
    }
  }

  /** Full off/record/replay logic around a producer. */
  async wrap<T, S>(
    kind: string,
    key: string,
    codec: Codec<T, S>,
    what: string,
    produce: () => Promise<{ value: T; meta: Record<string, unknown> }>,
  ): Promise<T> {
    const replayed = await this.replay(kind, key, codec, what);
    if (replayed !== undefined) return replayed;
    const { value, meta } = await produce();
    await this.record(kind, key, codec, value, meta);
    return value;
  }
}
