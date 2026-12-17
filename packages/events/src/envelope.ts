import { randomBytes } from 'node:crypto';
import { context, propagation } from '@opentelemetry/api';
import { z } from 'zod';

/**
 * Event envelope shared by every service (constitution III; spec 001: data-model.md,
 * EventEnvelope; contracts/events.md). Validated by Zod when written to the outbox and when read
 * by a consumer.
 */

/** Services that publish events (one Kafka topic each: `hotelia.<source>`). */
export const eventSourceSchema = z.enum([
  'gateway',
  'identity',
  'llm-gateway',
  'knowledge',
  'guests',
  'operations',
  'insights',
  'distribution',
  'approvals',
  'orchestrator',
]);
export type EventSource = z.infer<typeof eventSourceSchema>;

/** `<domain>.<entity>.<fact>`, e.g. `knowledge.document.indexed`. */
const eventTypeSchema = z.string().regex(/^[a-z]+(\.[a-z][a-zA-Z]*)+$/);

/** W3C trace context, e.g. `00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01`. */
const traceparentSchema = z.string().regex(/^[0-9a-f]{2}-[0-9a-f]{32}-[0-9a-f]{16}-[0-9a-f]{2}$/);

export const eventEnvelopeSchema = z.object({
  /** UUID v7 (time-ordered): the idempotency key of the consumers. */
  id: z.uuid({ version: 'v7' }),
  type: eventTypeSchema,
  version: z.number().int().positive(),
  source: eventSourceSchema,
  /** Hotel concerned, null for an event of the whole group. */
  hotelId: z.uuid().nullable(),
  occurredAt: z.iso.datetime(),
  /** Trace of the request that produced the event, null outside a trace. */
  traceparent: traceparentSchema.nullable(),
  payload: z.record(z.string(), z.unknown()),
});
export type EventEnvelope = z.infer<typeof eventEnvelopeSchema>;

/** A typed event: type, version, publishing service and payload schema. */
export interface EventDefinition<P extends z.ZodType<Record<string, unknown>>> {
  readonly type: string;
  readonly version: number;
  readonly source: EventSource;
  readonly payload: P;
}

export function defineEvent<P extends z.ZodType<Record<string, unknown>>>(
  definition: EventDefinition<P>,
): EventDefinition<P> {
  eventTypeSchema.parse(definition.type);
  z.number().int().positive().parse(definition.version);
  return definition;
}

/** Kafka topic of a publishing service. */
export const topicFor = (source: EventSource): string => `hotelia.${source}`;

/** UUID version 7 (RFC 9562): 48-bit Unix time in milliseconds, then random bits. */
export function uuidv7(now: number = Date.now()): string {
  const bytes = randomBytes(16);
  bytes.writeUIntBE(now, 0, 6);
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x70;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function activeTraceparent(): string | null {
  const carrier: Record<string, string> = {};
  propagation.inject(context.active(), carrier);
  const value = carrier.traceparent;
  return value !== undefined && traceparentSchema.safeParse(value).success ? value : null;
}

/** Builds a validated envelope; the payload is checked against the event's schema. */
export function createEnvelope<P extends z.ZodType<Record<string, unknown>>>(
  definition: EventDefinition<P>,
  input: { hotelId: string | null; payload: z.input<P>; now?: Date },
): EventEnvelope {
  const now = input.now ?? new Date();
  return eventEnvelopeSchema.parse({
    id: uuidv7(now.getTime()),
    type: definition.type,
    version: definition.version,
    source: definition.source,
    hotelId: input.hotelId,
    occurredAt: now.toISOString(),
    traceparent: activeTraceparent(),
    payload: definition.payload.parse(input.payload),
  });
}
