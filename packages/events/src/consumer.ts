import type { z } from 'zod';
import { eventEnvelopeSchema, type EventDefinition, type EventEnvelope } from './envelope.js';
import type { AnyPgDatabase } from './outbox.js';
import type { ProcessedEventsTable } from './tables.js';

export type ParsedMessage = { ok: true; envelope: EventEnvelope } | { ok: false; reason: string };

/** Parses and validates a Kafka message value; never throws (a bad message is skipped, logged). */
export function parseEventMessage(value: Buffer | string | null | undefined): ParsedMessage {
  if (value === null || value === undefined || value.length === 0) {
    return { ok: false, reason: 'empty message' };
  }
  let json: unknown;
  try {
    json = JSON.parse(value.toString());
  } catch {
    return { ok: false, reason: 'invalid JSON' };
  }
  const result = eventEnvelopeSchema.safeParse(json);
  return result.success
    ? { ok: true, envelope: result.data }
    : { ok: false, reason: `invalid envelope: ${result.error.issues[0]?.message ?? 'unknown'}` };
}

type Handler = (payload: Record<string, unknown>, envelope: EventEnvelope) => Promise<void> | void;

/**
 * Routes an envelope to the handler of its type and version, with the payload validated by the
 * event's schema. An unknown type or version is ignored (contracts/events.md): the caller logs it.
 */
export class EventDispatcher {
  private readonly handlers = new Map<string, { schema: z.ZodType; handle: Handler }>();

  on<P extends z.ZodType<Record<string, unknown>>>(
    definition: EventDefinition<P>,
    handle: (payload: z.output<P>, envelope: EventEnvelope) => Promise<void> | void,
  ): this {
    const key = `${definition.type}@${definition.version}`;
    if (this.handlers.has(key)) throw new Error(`A handler is already registered for ${key}`);
    this.handlers.set(key, { schema: definition.payload, handle: handle as Handler });
    return this;
  }

  /** 'handled', or 'ignored' for a type or version without handler. Throws if the handler fails. */
  async dispatch(envelope: EventEnvelope): Promise<'handled' | 'ignored'> {
    const entry = this.handlers.get(`${envelope.type}@${envelope.version}`);
    if (!entry) return 'ignored';
    const payload = entry.schema.parse(envelope.payload) as Record<string, unknown>;
    await entry.handle(payload, envelope);
    return 'handled';
  }
}

/**
 * Applies an event's effect at most once per consumer (data-model.md, processed_events): the
 * event id is recorded in the same transaction as the effect, so a redelivered event is skipped.
 * Returns false when the event had already been processed.
 */
export async function runIdempotently(
  db: AnyPgDatabase,
  processedEvents: ProcessedEventsTable,
  consumer: string,
  eventId: string,
  effect: (tx: AnyPgDatabase) => Promise<unknown>,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const inserted = await tx
      .insert(processedEvents)
      .values({ consumer, eventId })
      .onConflictDoNothing()
      .returning({ eventId: processedEvents.eventId });
    if (inserted.length === 0) return false;
    await effect(tx);
    return true;
  });
}
