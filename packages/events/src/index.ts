/**
 * @hotelia/events — event envelope, outbox and idempotent consumers on Kafka (constitution III;
 * spec 001, research R6).
 */
export {
  createEnvelope,
  defineEvent,
  eventEnvelopeSchema,
  eventSourceSchema,
  topicFor,
  uuidv7,
  type EventDefinition,
  type EventEnvelope,
  type EventSource,
} from './envelope.js';
export { eventTables, type OutboxTable, type ProcessedEventsTable } from './tables.js';
export {
  OutboxRelay,
  writeOutbox,
  type AnyPgDatabase,
  type EventPublisher,
  type OutboxRelayOptions,
  type OutgoingEvent,
  type RelayLogger,
} from './outbox.js';
export {
  EventDispatcher,
  parseEventMessage,
  runIdempotently,
  type ParsedMessage,
} from './consumer.js';
export {
  KafkaEventConsumer,
  KafkaPublisher,
  parseBrokers,
  type KafkaConnection,
  type KafkaEventConsumerOptions,
} from './kafka.js';
