import { sql } from 'drizzle-orm';
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';

/**
 * Database of a service: its own Postgres role, whose search_path is its own schema
 * (docker/postgres/init/10-service-schemas.sql). The role cannot read another service's schema
 * (constitution III).
 */
export interface ServiceDatabase<S extends Record<string, unknown>> {
  db: PostgresJsDatabase<S>;
  /** For GET /health. */
  ping(): Promise<void>;
  close(): Promise<void>;
}

export function createServiceDatabase<S extends Record<string, unknown>>(
  url: string,
  schema: S,
  options: { max?: number } = {},
): ServiceDatabase<S> {
  const client = postgres(url, { max: options.max ?? 10, onnotice: () => undefined });
  const db = drizzle(client, { schema });
  return {
    db,
    ping: async () => {
      await db.execute(sql`select 1`);
    },
    close: () => client.end({ timeout: 5 }),
  };
}
