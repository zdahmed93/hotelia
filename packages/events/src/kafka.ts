import { KafkaJS } from '@confluentinc/kafka-javascript';
import { parseEventMessage, type EventDispatcher } from './consumer.js';
import type { EventPublisher, OutgoingEvent, RelayLogger } from './outbox.js';

/**
 * Kafka adapters of @hotelia/events (spec 001, research R6), on @confluentinc/kafka-javascript
 * (KafkaJS-compatible API over librdkafka). Local: Kafka KRaft in Docker Compose; online: Amazon
 * MSK (spec 005).
 */

export interface KafkaConnection {
  /** host:port list, e.g. ['localhost:9092'] (KAFKA_BROKERS, comma-separated). */
  brokers: string[];
  clientId: string;
  logger?: RelayLogger;
}

export const parseBrokers = (value: string): string[] =>
  value
    .split(',')
    .map((b) => b.trim())
    .filter(Boolean);

function kafkaClient({ brokers, clientId }: KafkaConnection): KafkaJS.Kafka {
  return new KafkaJS.Kafka({
    kafkaJS: { brokers, clientId, logLevel: KafkaJS.logLevel.ERROR },
  });
}

/** Publishes envelopes as JSON; waits for every in-sync replica (acks: -1), idempotent producer. */
export class KafkaPublisher implements EventPublisher {
  private producer: KafkaJS.Producer | undefined;
  private connecting: Promise<KafkaJS.Producer> | undefined;

  constructor(private readonly connection: KafkaConnection) {}

  private connect(): Promise<KafkaJS.Producer> {
    this.connecting ??= (async () => {
      const producer = kafkaClient(this.connection).producer({
        kafkaJS: { acks: -1, idempotent: true },
      });
      await producer.connect();
      this.producer = producer;
      return producer;
    })().catch((error: unknown) => {
      this.connecting = undefined;
      throw error;
    });
    return this.connecting;
  }

  async publish(events: OutgoingEvent[]): Promise<void> {
    if (events.length === 0) return;
    const producer = await this.connect();
    const byTopic = new Map<string, OutgoingEvent[]>();
    for (const event of events) {
      byTopic.set(event.topic, [...(byTopic.get(event.topic) ?? []), event]);
    }
    await Promise.all(
      [...byTopic].map(([topic, batch]) =>
        producer.send({
          topic,
          messages: batch.map(({ key, envelope }) => ({
            key,
            value: JSON.stringify(envelope),
            headers: {
              'event-type': envelope.type,
              'event-version': String(envelope.version),
              ...(envelope.traceparent ? { traceparent: envelope.traceparent } : {}),
            },
          })),
        }),
      ),
    );
  }

  async disconnect(): Promise<void> {
    const producer = this.producer;
    this.producer = undefined;
    this.connecting = undefined;
    await producer?.disconnect();
  }
}

export interface KafkaEventConsumerOptions extends Omit<KafkaConnection, 'clientId'> {
  clientId?: string;
  /** Consumer group: one per consuming service and purpose, e.g. `approvals.reviews`. */
  groupId: string;
  topics: string[];
  dispatcher: EventDispatcher;
}

/**
 * Reads topics and hands each valid envelope to the dispatcher. A malformed message or an unknown
 * type is logged and skipped; a handler error is thrown back to the client, which retries the
 * message (handlers are idempotent).
 */
export class KafkaEventConsumer {
  private consumer: KafkaJS.Consumer | undefined;

  constructor(private readonly options: KafkaEventConsumerOptions) {}

  async start(): Promise<void> {
    const { brokers, groupId, topics, dispatcher, logger } = this.options;
    const consumer = kafkaClient({
      brokers,
      clientId: this.options.clientId ?? groupId,
    }).consumer({ kafkaJS: { groupId, fromBeginning: true } });
    await consumer.connect();
    await consumer.subscribe({ topics });
    this.consumer = consumer;
    await consumer.run({
      eachMessage: async ({ topic, message }) => {
        const parsed = parseEventMessage(message.value);
        if (!parsed.ok) {
          logger?.warn(
            `Skipped a message of ${topic} (offset ${message.offset}): ${parsed.reason}`,
          );
          return;
        }
        const outcome = await dispatcher.dispatch(parsed.envelope);
        if (outcome === 'ignored') {
          logger?.warn(
            `No handler for ${parsed.envelope.type} v${parsed.envelope.version} on ${topic}: ignored`,
          );
        }
      },
    });
  }

  async stop(): Promise<void> {
    const consumer = this.consumer;
    this.consumer = undefined;
    await consumer?.disconnect();
  }
}
