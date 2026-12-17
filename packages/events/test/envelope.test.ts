import { context, propagation, trace, TraceFlags } from '@opentelemetry/api';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import { W3CTraceContextPropagator } from '@opentelemetry/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  createEnvelope,
  defineEvent,
  eventEnvelopeSchema,
  topicFor,
  uuidv7,
} from '../src/index.js';

/** data-model.md, EventEnvelope ; contracts/events.md. */
const documentIndexed = defineEvent({
  type: 'knowledge.document.indexed',
  version: 1,
  source: 'knowledge',
  payload: z.object({ documentId: z.string(), passages: z.number().int() }),
});

describe('uuidv7', () => {
  it('produces RFC 9562 version 7 UUIDs ordered by time', () => {
    const a = uuidv7(1_800_000_000_000);
    const b = uuidv7(1_800_000_000_001);
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(a < b).toBe(true);
    expect(uuidv7()).not.toBe(uuidv7());
  });
});

describe('event envelope', () => {
  it('creates a valid envelope with id, type, version, source and payload', () => {
    const envelope = createEnvelope(documentIndexed, {
      hotelId: null,
      payload: { documentId: 'procedure-securite', passages: 6 },
    });
    expect(eventEnvelopeSchema.parse(envelope)).toEqual(envelope);
    expect(envelope).toMatchObject({
      type: 'knowledge.document.indexed',
      version: 1,
      source: 'knowledge',
      hotelId: null,
    });
    expect(z.iso.datetime().safeParse(envelope.occurredAt).success).toBe(true);
  });

  it('validates the payload with the event schema', () => {
    expect(() =>
      createEnvelope(documentIndexed, {
        hotelId: null,
        payload: { documentId: 'x', passages: 'six' } as never,
      }),
    ).toThrow();
  });

  it('rejects a non-v7 id, a bad type, version 0 and a non-uuid hotel', () => {
    const ok = createEnvelope(documentIndexed, {
      hotelId: null,
      payload: { documentId: 'x', passages: 1 },
    });
    const bad = [
      { ...ok, id: '0193f5a2-7c1e-4b8a-9d2f-4e5a6b7c8d9e' },
      { ...ok, type: 'Indexed' },
      { ...ok, version: 0 },
      { ...ok, hotelId: 'AUR-LYS-01' },
    ];
    for (const envelope of bad) {
      expect(eventEnvelopeSchema.safeParse(envelope).success).toBe(false);
    }
  });

  it('names one topic per source service', () => {
    expect(topicFor('knowledge')).toBe('hotelia.knowledge');
  });
});

describe('trace context', () => {
  // What the OpenTelemetry SDK registers in a service (packages/service-kit/src/tracing.ts).
  beforeAll(() => {
    context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
    propagation.setGlobalPropagator(new W3CTraceContextPropagator());
  });
  afterAll(() => {
    propagation.disable();
    context.disable();
  });

  it('carries the active trace in traceparent', () => {
    const spanContext = {
      traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
      spanId: '00f067aa0ba902b7',
      traceFlags: TraceFlags.SAMPLED,
    };
    const active = trace.setSpanContext(context.active(), spanContext);
    const envelope = context.with(active, () =>
      createEnvelope(documentIndexed, { hotelId: null, payload: { documentId: 'x', passages: 1 } }),
    );
    expect(envelope.traceparent).toBe('00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01');
  });

  it('leaves traceparent null outside a trace', () => {
    const envelope = createEnvelope(documentIndexed, {
      hotelId: null,
      payload: { documentId: 'x', passages: 1 },
    });
    expect(envelope.traceparent).toBeNull();
  });
});
