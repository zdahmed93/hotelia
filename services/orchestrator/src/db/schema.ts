import { eventTables } from '@hotelia/events/tables';

/**
 * Tables of the orchestrator service, all in its own Postgres schema (constitution III). Skeleton for
 * now (spec 001): only the event tables; the business tables come with the specs of pole 6, supervisor 6.1.
 * Never export the pgSchema object itself: drizzle-kit would emit a CREATE SCHEMA, and the schema
 * is created by docker/postgres/init/10-service-schemas.sql, owned by the service's role.
 */
export const { outbox, processedEvents } = eventTables('orchestrator');
