import type { BaseCallbackHandler } from '@langchain/core/callbacks/base';
import { CallbackHandler } from '@langfuse/langchain';
import { LangfuseSpanProcessor } from '@langfuse/otel';
import { propagateAttributes, startActiveObservation, startObservation } from '@langfuse/tracing';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { ParentBasedSampler, TraceIdRatioBasedSampler } from '@opentelemetry/sdk-trace-base';
import { loadConfig, type Env } from './config.js';
import { consoleLogger, type Logger } from './logger.js';

/**
 * Langfuse tracing (ADR 0001, point 12). Langfuse JS is OpenTelemetry-based: a NodeSDK with the
 * LangfuseSpanProcessor exports the spans; the LangChain CallbackHandler turns each model call
 * into a generation. This is the only file allowed to import @langfuse/* and @opentelemetry/*.
 *
 * - initTracing(): once at startup of each server process (API, worker, scripts); idempotent.
 *   Never in the web or mobile apps. Without Langfuse keys it is a silent no-op.
 * - shutdownTracing(): flushes pending spans (end of scripts such as llm:check).
 * - Sampling: LANGFUSE_SAMPLE_RATE through a TraceIdRatioBasedSampler (parent-based).
 */

export interface TraceTags {
  provider: string;
  model: string;
  role: string;
  profile: string;
  feature?: string;
  hotel?: string;
  cache: 'hit' | 'miss';
  fallback: boolean;
  /** Primary model of the role when a fallback answered. */
  fallbackFrom?: string;
}

/** Scope of one model call: handlers to pass to LangChain + a runner that propagates trace attributes. */
export interface TraceScope {
  callbacks: BaseCallbackHandler[];
  run<T>(fn: () => T): T;
}

/** A point-in-time event without a model call (e.g. a degraded step), with extra tags. */
export interface TraceEventDetails {
  level: 'WARNING' | 'ERROR';
  message: string;
  /** Extra trace tags, e.g. `rerank:degraded`. */
  tags?: string[];
}

export interface Tracer {
  /** For LangChain chat model calls (CallbackHandler). */
  scope(tags: TraceTags): TraceScope;
  /** For calls outside LangChain callbacks: embeddings and transcriptions. */
  observe<T>(
    kind: 'embedding' | 'generation',
    tags: TraceTags,
    input: unknown,
    fn: () => Promise<T>,
    output?: (value: T) => unknown,
  ): Promise<T>;
  /** Records an event (Langfuse event observation) with the call tags plus `details.tags`. */
  event(name: string, tags: TraceTags, details: TraceEventDetails): void;
}

interface TracingState {
  enabled: boolean;
  sdk?: NodeSDK;
}

let state: TracingState | undefined;

export function initTracing(env: Env = process.env, logger: Logger = consoleLogger): boolean {
  if (state !== undefined) return state.enabled;
  const config = loadConfig(env);
  const publicKey = config.LANGFUSE_PUBLIC_KEY;
  const secretKey = config.LANGFUSE_SECRET_KEY;
  if (publicKey === undefined || secretKey === undefined) {
    state = { enabled: false };
    return false;
  }
  const sdk = new NodeSDK({
    spanProcessors: [
      new LangfuseSpanProcessor({ publicKey, secretKey, baseUrl: config.LANGFUSE_HOST }),
    ],
    sampler: new ParentBasedSampler({
      root: new TraceIdRatioBasedSampler(config.LANGFUSE_SAMPLE_RATE),
    }),
    instrumentations: [],
  });
  sdk.start();
  state = { enabled: true, sdk };
  logger.info(
    `Langfuse tracing enabled (${config.LANGFUSE_HOST}, sample rate ${config.LANGFUSE_SAMPLE_RATE})`,
  );
  return true;
}

export function isTracingEnabled(): boolean {
  return state?.enabled === true;
}

export async function shutdownTracing(): Promise<void> {
  const current = state;
  state = undefined;
  await current?.sdk?.shutdown();
}

export function traceTagList(tags: TraceTags): string[] {
  const list = [
    `provider:${tags.provider}`,
    `model:${tags.model}`,
    `role:${tags.role}`,
    `profile:${tags.profile}`,
    `cache:${tags.cache}`,
    `fallback:${tags.fallback ? 'yes' : 'no'}`,
  ];
  if (tags.feature !== undefined) list.push(`feature:${tags.feature}`);
  if (tags.hotel !== undefined) list.push(`hotel:${tags.hotel}`);
  return list;
}

export function traceMetadata(tags: TraceTags): Record<string, string> {
  const metadata: Record<string, string> = {
    provider: tags.provider,
    model: tags.model,
    role: tags.role,
    profile: tags.profile,
    cache: tags.cache,
    fallback: tags.fallback ? 'yes' : 'no',
  };
  if (tags.feature !== undefined) metadata.feature = tags.feature;
  if (tags.hotel !== undefined) metadata.hotel = tags.hotel;
  if (tags.fallbackFrom !== undefined) metadata.fallbackFrom = tags.fallbackFrom;
  return metadata;
}

const noopScope: TraceScope = { callbacks: [], run: (fn) => fn() };

/**
 * Default tracer. The CallbackHandler sets trace-level tags only for root chains, so the
 * attributes are also propagated through the OpenTelemetry context around the call.
 */
export const langfuseTracer: Tracer = {
  scope(tags) {
    if (!isTracingEnabled()) return noopScope;
    const list = traceTagList(tags);
    const metadata = traceMetadata(tags);
    const handler = new CallbackHandler({ tags: list, traceMetadata: metadata });
    return {
      callbacks: [handler],
      run: (fn) => propagateAttributes({ tags: list, metadata, traceName: `llm.${tags.role}` }, fn),
    };
  },
  observe(kind, tags, input, fn, output) {
    if (!isTracingEnabled()) return fn();
    const list = traceTagList(tags);
    const metadata = traceMetadata(tags);
    const name = `llm.${tags.role}`;
    const body = async (observation: {
      update(attributes: Record<string, unknown>): unknown;
    }): Promise<Awaited<ReturnType<typeof fn>>> => {
      observation.update({ input, model: tags.model, metadata });
      try {
        const value = await fn();
        observation.update({ output: output ? output(value) : undefined });
        return value;
      } catch (error) {
        observation.update({ level: 'ERROR', statusMessage: String(error) });
        throw error;
      }
    };
    return propagateAttributes({ tags: list, metadata, traceName: name }, () =>
      kind === 'embedding'
        ? startActiveObservation(name, body, { asType: 'embedding' })
        : startActiveObservation(name, body, { asType: 'generation' }),
    );
  },
  event(name, tags, details) {
    if (!isTracingEnabled()) return;
    const list = [...traceTagList(tags), ...(details.tags ?? [])];
    const metadata = traceMetadata(tags);
    propagateAttributes({ tags: list, metadata, traceName: `llm.${tags.role}` }, () => {
      // Events are ended at creation.
      startObservation(
        name,
        { level: details.level, statusMessage: details.message, metadata },
        { asType: 'event' },
      );
    });
  },
};
