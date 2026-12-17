import { inArray, isNull, sql } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import type { EventEnvelope } from './envelope.js';
import type { OutboxTable } from './tables.js';

/**
 * Any Drizzle Postgres database or transaction, whatever the service's schema typing.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the relational schema of each service differs; only the core query builder is used here
export type AnyPgDatabase = PgDatabase<PgQueryResultHKT, any, any>;

/** One message for Kafka. */
export interface OutgoingEvent {
  topic: string;
  key: string;
  envelope: EventEnvelope;
}

/** Publishes events; resolves only once the broker has acknowledged every message. */
export interface EventPublisher {
  publish(events: OutgoingEvent[]): Promise<void>;
  disconnect(): Promise<void>;
}

/**
 * Writes an event to the outbox. Call it inside the business transaction: the event exists if and
 * only if the business change was committed.
 */
export async function writeOutbox(
  tx: AnyPgDatabase,
  outbox: OutboxTable,
  envelope: EventEnvelope,
  target: { topic: string; key: string },
): Promise<void> {
  await tx
    .insert(outbox)
    .values({ id: envelope.id, topic: target.topic, key: target.key, envelope });
}

export interface RelayLogger {
  warn(message: string): void;
  error(message: string, error?: unknown): void;
}

export interface OutboxRelayOptions {
  db: AnyPgDatabase;
  outbox: OutboxTable;
  publisher: EventPublisher;
  /** Events per batch (default 100). */
  batchSize?: number;
  logger?: RelayLogger;
}

/**
 * Publishes the pending events of the outbox (spec 001, research R6). Rows are locked with
 * `FOR UPDATE SKIP LOCKED`, so two relays never publish the same row at the same time; a row is
 * marked published only after Kafka acknowledged it. Delivery is at-least-once: consumers are
 * idempotent.
 */
export class OutboxRelay {
  private timer: NodeJS.Timeout | undefined;
  private running: Promise<unknown> | undefined;

  constructor(private readonly options: OutboxRelayOptions) {}

  /** Publishes one batch; returns how many events were published. Throws if publishing failed. */
  async publishPending(): Promise<number> {
    const { db, outbox, publisher, batchSize = 100 } = this.options;
    let failure: unknown;
    const published = await db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(outbox)
        .where(isNull(outbox.publishedAt))
        .orderBy(outbox.createdAt)
        .limit(batchSize)
        .for('update', { skipLocked: true });
      if (rows.length === 0) return 0;
      const ids = rows.map((row) => row.id);
      try {
        await publisher.publish(
          rows.map((row) => ({ topic: row.topic, key: row.key, envelope: row.envelope })),
        );
      } catch (error) {
        // Keep the rows pending, count the attempt, and report the failure after commit.
        failure = error;
        await tx
          .update(outbox)
          .set({ attempts: sql`${outbox.attempts} + 1` })
          .where(inArray(outbox.id, ids));
        return 0;
      }
      await tx.update(outbox).set({ publishedAt: new Date() }).where(inArray(outbox.id, ids));
      return rows.length;
    });
    if (failure !== undefined) throw failure;
    return published;
  }

  /** Polls the outbox every `intervalMs` until stop(). */
  start(intervalMs = 1000): void {
    if (this.timer) return;
    const tick = async () => {
      try {
        // Drain: keep publishing while full batches come back.
        while ((await this.publishPending()) === (this.options.batchSize ?? 100));
      } catch (error) {
        this.options.logger?.error('Outbox relay: publishing failed, will retry', error);
      }
    };
    this.timer = setInterval(() => {
      if (!this.running) this.running = tick().finally(() => (this.running = undefined));
    }, intervalMs);
    this.timer.unref();
  }

  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    await this.running;
  }
}
