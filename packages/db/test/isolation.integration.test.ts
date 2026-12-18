import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  applyServiceSchemas,
  migrateServices,
  migrateServiceSchema,
  SERVICE_TARGETS,
  serviceDatabaseUrl,
  type ServiceTarget,
} from '../src/services.js';
import { prepareTestDatabase } from '../src/testing.js';

const url = await prepareTestDatabase('hotelia_isolation_test');
const reachable = url !== undefined;

const target = (service: string): ServiceTarget => {
  const found = SERVICE_TARGETS.find((t) => t.service === service);
  if (!found) throw new Error(`unknown service ${service}`);
  return found;
};

/** Matches a query rejected by Postgres for lack of privilege (SQLSTATE 42501). */
const denied = expect.objectContaining({ code: '42501' });

describe('serviceDatabaseUrl', () => {
  const base = 'postgresql://hotelia:hotelia@db.example:5433/hotelia_test';

  it("keeps the database of the admin URL and uses the service's local role by default", () => {
    const url = new URL(serviceDatabaseUrl(base, target('llm-gateway'), {}));
    expect([url.username, url.password, url.host, url.pathname]).toEqual([
      'svc_llm_gateway',
      'svc_llm_gateway',
      'db.example:5433',
      '/hotelia_test',
    ]);
  });

  it('takes only the credentials of <PREFIX>_DATABASE_URL, never its database', () => {
    const env = { GUESTS_DATABASE_URL: 'postgresql://svc_guests:s3cret@elsewhere:5432/hotelia' };
    const url = new URL(serviceDatabaseUrl(base, target('guests'), env));
    expect([url.username, url.password, url.host, url.pathname]).toEqual([
      'svc_guests',
      's3cret',
      'db.example:5433',
      '/hotelia_test',
    ]);
  });
});

describe.skipIf(!reachable)('one schema and one role per service (constitution III)', () => {
  let admin: postgres.Sql;
  const as = (service: string) =>
    postgres(serviceDatabaseUrl(url!, target(service), {}), { max: 1, onnotice: () => undefined });

  beforeAll(async () => {
    if (!url) throw new Error('unreachable');
    admin = postgres(url, { max: 1, onnotice: () => undefined });
    await applyServiceSchemas(url);
    await migrateServices(url, {});
  });

  afterAll(async () => {
    await admin?.end({ timeout: 1 });
  });

  it('gives every service its own schema, owned by its own role', async () => {
    const rows = await admin<{ schema: string; owner: string }[]>`
      select nspname as schema, pg_get_userbyid(nspowner) as owner from pg_namespace
      where nspname in ${admin(SERVICE_TARGETS.map((t) => t.schema))}`;
    expect(rows.map((r) => [r.schema, r.owner]).sort()).toEqual(
      SERVICE_TARGETS.map((t) => [t.schema, `svc_${t.schema}`]).sort(),
    );
  });

  it("applies a service's migrations with its role and keeps the journal in its schema", async () => {
    const tables = await admin<{ tablename: string; tableowner: string }[]>`
      select tablename, tableowner from pg_tables where schemaname = 'guests' order by tablename`;
    expect(tables).toEqual([
      { tablename: '__drizzle_migrations', tableowner: 'svc_guests' },
      { tablename: 'outbox', tableowner: 'svc_guests' },
      { tablename: 'processed_events', tableowner: 'svc_guests' },
    ]);
  });

  it('is idempotent: a second run applies nothing', async () => {
    const results = await migrateServices(url!, {});
    expect(results.every((r) => r.applied === null || r.applied === 0)).toBe(true);
    expect(results.find((r) => r.service === 'guests')?.applied).toBe(0);
  });

  it('lets a service read and write its own tables', async () => {
    const guests = as('guests');
    try {
      // Unqualified: the role's search_path is its own schema.
      const [row] = await guests<{ id: string }[]>`
        insert into outbox (id, topic, key, envelope)
        values (gen_random_uuid(), 'hotelia.guests', 'k', '{}'::jsonb) returning id`;
      const deleted = await guests`delete from guests.outbox where id = ${row!.id}`;
      expect(deleted.count).toBe(1);
    } finally {
      await guests.end({ timeout: 1 });
    }
  });

  it("denies a service any access to another service's schema", async () => {
    // spec 001: the knowledge role cannot read identity's tables; identity's arrive with US1
    // (T020), every skeleton already has its event tables.
    const knowledge = as('knowledge');
    const operations = as('operations');
    try {
      await expect(knowledge`select * from guests.outbox`).rejects.toEqual(denied);
      await expect(operations`select * from guests.processed_events`).rejects.toEqual(denied);
      await expect(
        operations`insert into guests.processed_events (consumer, event_id)
          values ('x', gen_random_uuid())`,
      ).rejects.toEqual(denied);
      await expect(knowledge`create table identity.stolen (id int)`).rejects.toEqual(denied);
    } finally {
      await knowledge.end({ timeout: 1 });
      await operations.end({ timeout: 1 });
    }
  });

  it('denies a service the public schema and the creation of new schemas', async () => {
    const guests = as('guests');
    try {
      await expect(guests`create table public.stolen (id int)`).rejects.toEqual(denied);
      await expect(guests`create schema rogue`).rejects.toEqual(denied);
    } finally {
      await guests.end({ timeout: 1 });
    }
  });

  it('refuses to migrate a schema with a role that does not own it', async () => {
    // The admin role would own the tables, and the service role could no longer use them.
    await expect(migrateServiceSchema(url!, target('guests'))).rejects.toThrow(
      /must run as svc_guests/,
    );
  });
});
