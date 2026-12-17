import { KafkaJS } from '@confluentinc/kafka-javascript';
import { parseBrokers } from './kafka.js';

/**
 * Helpers for integration tests (import from '@hotelia/events/testing', never from app code).
 * Returns the brokers when Kafka answers, undefined when it is unreachable locally (tests are then
 * skipped with a warning); throws in CI, where Kafka is a service container.
 */
export async function prepareKafka(
  value: string | undefined = process.env.KAFKA_BROKERS,
): Promise<string[] | undefined> {
  const brokers = parseBrokers(value ?? 'localhost:9092');
  const admin = new KafkaJS.Kafka({
    kafkaJS: { brokers, clientId: 'hotelia-test-probe', logLevel: KafkaJS.logLevel.NOTHING },
  }).admin();
  try {
    await withTimeout(admin.connect(), 5000);
    await withTimeout(admin.listTopics(), 5000);
    return brokers;
  } catch {
    if (process.env.CI) {
      throw new Error(`Integration tests need Kafka in CI (KAFKA_BROKERS=${brokers.join(',')})`);
    }
    console.warn(
      '[events] Kafka unreachable: integration tests skipped. Run `docker compose up -d`.',
    );
    return undefined;
  } finally {
    await admin.disconnect().catch(() => undefined);
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), ms).unref()),
  ]);
}
