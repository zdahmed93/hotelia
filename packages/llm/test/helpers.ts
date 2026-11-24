import type { Clock } from '../src/ratelimit.js';
import type { Logger } from '../src/logger.js';
import type { ProviderId } from '../src/config.js';
import { createLlmClient, type LlmClient, type LlmClientOptions } from '../src/models.js';
import type { ProviderDefinition } from '../src/provider.js';
import {
  createFakeProvider,
  type FakeChatModel,
  type FakeResponder,
} from '../src/providers/fake.js';
import { MemoryQuotaStore } from '../src/ratelimit.js';
import { PROVIDERS } from '../src/registry.js';
import type { TraceEventDetails, TraceScope, TraceTags, Tracer } from '../src/tracing.js';

/** Deterministic clock: sleeping advances time instantly and records the waits. */
export class FakeClock implements Clock {
  readonly sleeps: number[] = [];
  constructor(public current = Date.UTC(2026, 10, 24, 12, 0, 0)) {}

  now(): number {
    return this.current;
  }

  sleep(ms: number): Promise<void> {
    this.sleeps.push(ms);
    this.current += ms;
    return Promise.resolve();
  }
}

export class MemoryLogger implements Logger {
  readonly infos: string[] = [];
  readonly warnings: string[] = [];
  info(message: string): void {
    this.infos.push(message);
  }
  warn(message: string): void {
    this.warnings.push(message);
  }
}

/** Env with the four free-tier keys set (dummy values: unit tests never reach the network). */
export const FREE_KEYS = {
  MISTRAL_API_KEY: 'test-mistral',
  GROQ_API_KEY: 'test-groq',
  GOOGLE_API_KEY: 'test-google',
  OPENROUTER_API_KEY: 'test-openrouter',
} as const;

/** Real provider definition (keys, capabilities, limits, budget) with fake factories. */
export function fakeOf(
  real: ProviderDefinition,
  responder?: FakeResponder,
  onCreate?: (model: FakeChatModel) => void,
): ProviderDefinition {
  const fake = createFakeProvider({
    id: real.id,
    ...(responder ? { responder } : {}),
    ...(onCreate ? { onCreate } : {}),
  });
  return {
    ...real,
    createChatModel: fake.createChatModel,
    createEmbeddings: fake.createEmbeddings,
    createTranscriber: fake.createTranscriber,
  };
}

/** Tracer that records the tags of every call and every event. */
export class RecordingTracer implements Tracer {
  readonly calls: TraceTags[] = [];
  readonly events: { name: string; tags: TraceTags; details: TraceEventDetails }[] = [];
  event(name: string, tags: TraceTags, details: TraceEventDetails): void {
    this.events.push({ name, tags, details });
  }
  scope(tags: TraceTags): TraceScope {
    this.calls.push(tags);
    return { callbacks: [], run: (fn) => fn() };
  }
  observe<T>(_kind: string, tags: TraceTags, _input: unknown, fn: () => Promise<T>): Promise<T> {
    this.calls.push(tags);
    return fn();
  }
}

export interface TestClient {
  client: LlmClient;
  clock: FakeClock;
  logger: MemoryLogger;
  tracer: RecordingTracer;
  /** Every fake chat model created, by "provider:model". */
  models: Map<string, FakeChatModel>;
}

/**
 * Client on the real profiles where every network provider is replaced by a scripted fake.
 * `responders` maps a provider id to its script (default: echo).
 */
export function testClient(
  env: Record<string, string | undefined> = {},
  responders: Partial<Record<ProviderId, FakeResponder>> = {},
  options: Partial<LlmClientOptions> = {},
): TestClient {
  const clock = new FakeClock();
  const logger = new MemoryLogger();
  const tracer = new RecordingTracer();
  const models = new Map<string, FakeChatModel>();
  const providers = Object.fromEntries(
    (Object.keys(PROVIDERS) as ProviderId[]).map((id) => [
      id,
      fakeOf(PROVIDERS[id], responders[id], (m) => models.set(`${m.provider}:${m.model}`, m)),
    ]),
  ) as Record<ProviderId, ProviderDefinition>;
  const client = createLlmClient({
    env: { ...FREE_KEYS, ...env },
    providers,
    clock,
    logger,
    tracer,
    quotaStore: new MemoryQuotaStore(),
    random: () => 0.5,
    ...options,
  });
  return { client, clock, logger, tracer, models };
}

/** Error shaped like a provider SDK error (status + headers). */
export function httpError(status: number, headers: Record<string, string> = {}): Error {
  return Object.assign(new Error(`${status} simulated provider error`), {
    status,
    headers: new Headers(headers),
  });
}
