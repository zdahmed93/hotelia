import { prepareTestDatabase } from '@hotelia/db/testing';
import { eq, isNull, sql } from 'drizzle-orm';
import { pgSchema, text, uuid } from 'drizzle-orm/pg-core';
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  createEnvelope,
  defineEvent,
  EventDispatcher,
  eventTables,
  KafkaEventConsumer,
  KafkaPublisher,
  OutboxRelay,
  runIdempotently,
  writeOutbox,
  type EventEnvelope,
} from '../src/index.js';
import { prepareKafka } from '../src/testing.js';

/**
 * Outbox → Kafka → idempotent consumer, against the Postgres and Kafka of Docker (spec 001,
 * research R6; data-model.md, outbox.* and processed_events.*). Skipped locally when Postgres or
 * Kafka is down, required in CI.
 */
const SCHEMA = 'evt_test';
const events = eventTables(SCHEMA);
const things = pgSchema(SCHEMA).table('things', {
  id: uuid('id').primaryKey(),
  name: text('name').notNull(),
});

const thingCreated = defineEvent({
  type: 'test.thing.created',
  version: 1,
  source: 'knowledge',
  payload: z.object({ thingId: z.uuid(), name: z.string() }),
});

const DDL = `
  drop schema if exists ${SCHEMA} cascade;
  create schema ${SCHEMA};
  create table ${SCHEMA}.things (id uuid primary key, name text not null);
  create table ${SCHEMA}.outbox (
    id uuid primary key, topic text not null, key text not null, envelope jsonb not null,
    created_at timestamptz not null default now(), published_at timestamptz,
    attempts integer not null default 0);
  create table ${SCHEMA}.processed_events (
    consumer text not null, event_id uuid not null,
    processed_at timestamptz not null default now(),
    primary key (consumer, event_id));
  create table ${SCHEMA}.effects (event_id uuid not null);
`;

const databaseUrl = await prepareTestDatabase('events_test');
const brokers = await prepareKafka();
const ready = databaseUrl !== undefined && brokers !== undefined;

describe.skipIf(!ready)('outbox → Kafka → idempotent consumer', () => {
  let client: postgres.Sql;
  let db: PostgresJsDatabase;
  let publisher: KafkaPublisher;
  const topic = `hotelia.test_${process.pid}_${Date.now()}`;

  beforeAll(async () => {
    client = postgres(databaseUrl!, { max: 4, onnotice: () => undefined });
    db = drizzle(client);
    await client.unsafe(DDL);
    publisher = new KafkaPublisher({ brokers: brokers!, clientId: 'events-test' });
  });

  afterAll(async () => {
    await publisher?.disconnect();
    await client?.end({ timeout: 5 });
  });

  const insertThing = (name: string) =>
    db.transaction(async (tx) => {
      const thingId = crypto.randomUUID();
      await tx.insert(things).values({ id: thingId, name });
      const envelope = createEnvelope(thingCreated, { hotelId: null, payload: { thingId, name } });
      await writeOutbox(tx, events.outbox, envelope, { topic, key: thingId });
      return envelope;
    });

  it('writes nothing to the outbox when the business transaction rolls back', async () => {
    await expect(
      db.transaction(async (tx) => {
        const thingId = crypto.randomUUID();
        await tx.insert(things).values({ id: thingId, name: 'rolled back' });
        await writeOutbox(
          tx,
          events.outbox,
          createEnvelope(thingCreated, { hotelId: null, payload: { thingId, name: 'x' } }),
          { topic, key: thingId },
        );
        throw new Error('business failure');
      }),
    ).rejects.toThrow('business failure');
    expect(await db.select().from(events.outbox)).toHaveLength(0);
  });

  it('publishes each event once and marks it published', async () => {
    const first = await insertThing('first');
    const second = await insertThing('second');
    const relay = new OutboxRelay({ db, outbox: events.outbox, publisher });

    expect(await relay.publishPending()).toBe(2);
    expect(await relay.publishPending()).toBe(0);
    const pending = await db.select().from(events.outbox).where(isNull(events.outbox.publishedAt));
    expect(pending).toHaveLength(0);

    // Read the topic and apply each message twice: only one effect per event.
    const received: EventEnvelope[] = [];
    const dispatcher = new EventDispatcher().on(thingCreated, async (_payload, envelope) => {
      for (let i = 0; i < 2; i++) {
        await runIdempotently(db, events.processedEvents, 'test-consumer', envelope.id, (tx) =>
          tx.execute(
            sql`insert into ${sql.raw(SCHEMA)}.effects (event_id) values (${envelope.id})`,
          ),
        );
      }
      received.push(envelope);
    });
    const consumer = new KafkaEventConsumer({
      brokers: brokers!,
      groupId: `events-test-${process.pid}-${Date.now()}`,
      topics: [topic],
      dispatcher,
    });
    await consumer.start();
    try {
      await expect.poll(() => received.length, { timeout: 30_000, interval: 250 }).toBe(2);
    } finally {
      await consumer.stop();
    }

    expect(received.map((e) => e.id).sort()).toEqual([first.id, second.id].sort());
    expect(received[0]?.traceparent ?? null).toBeNull();
    const effects = await client.unsafe(`select event_id from ${SCHEMA}.effects`);
    expect(effects).toHaveLength(2);
    const processed = await db
      .select()
      .from(events.processedEvents)
      .where(eq(events.processedEvents.consumer, 'test-consumer'));
    expect(processed).toHaveLength(2);
  });

  it('keeps an event pending and counts the attempt when publishing fails', async () => {
    const envelope = await insertThing('third');
    const failing = {
      publish: () => Promise.reject(new Error('broker down')),
      disconnect: () => Promise.resolve(),
    };
    const relay = new OutboxRelay({ db, outbox: events.outbox, publisher: failing });
    await expect(relay.publishPending()).rejects.toThrow('broker down');
    const [row] = await db.select().from(events.outbox).where(eq(events.outbox.id, envelope.id));
    expect(row?.publishedAt).toBeNull();
    expect(row?.attempts).toBe(1);
  });
});
