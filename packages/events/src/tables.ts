import { sql } from 'drizzle-orm';
import {
  index,
  integer,
  jsonb,
  pgSchema,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import type { EventEnvelope } from './envelope.js';

/**
 * The two event tables every service has in its own schema (spec 001, data-model.md, « Tables
 * communes »): the outbox, written in the business transaction, and the processed events of its
 * consumers. A service declares them in its `src/db/schema.ts`
 * (`export const { outbox, processedEvents } = eventTables('knowledge')`), so drizzle-kit
 * generates them with the service's other tables.
 */
export function eventTables(schemaName: string) {
  const schema = pgSchema(schemaName);

  /** data-model.md: outbox.id, topic, key, envelope, created_at, published_at, attempts. */
  const outbox = schema.table(
    'outbox',
    {
      /** The event id (UUID v7). */
      id: uuid('id').primaryKey(),
      topic: text('topic').notNull(),
      /** Kafka message key: the hotel or the aggregate id, to keep the order per aggregate. */
      key: text('key').notNull(),
      envelope: jsonb('envelope').$type<EventEnvelope>().notNull(),
      createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
      /** Set once Kafka has acknowledged the message. */
      publishedAt: timestamp('published_at', { withTimezone: true }),
      attempts: integer('attempts').notNull().default(0),
    },
    (t) => [
      index('outbox_pending_idx')
        .on(t.createdAt)
        .where(sql`${t.publishedAt} is null`),
    ],
  );

  /**
   * data-model.md: processed_events.event_id, consumer, processed_at. The key is (consumer,
   * event_id): two consumers of the same service may each handle the same event once.
   */
  const processedEvents = schema.table(
    'processed_events',
    {
      consumer: text('consumer').notNull(),
      eventId: uuid('event_id').notNull(),
      processedAt: timestamp('processed_at', { withTimezone: true }).notNull().defaultNow(),
    },
    (t) => [primaryKey({ columns: [t.consumer, t.eventId] })],
  );

  return { outbox, processedEvents };
}

export type OutboxTable = ReturnType<typeof eventTables>['outbox'];
export type ProcessedEventsTable = ReturnType<typeof eventTables>['processedEvents'];
