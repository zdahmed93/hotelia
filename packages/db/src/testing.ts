import postgres from 'postgres';

/**
 * Helpers for integration tests (import from '@hotelia/db/testing', never from app code).
 * Each package gets its own disposable database (`<name>`, which must end in `_test`), and each
 * Vitest run its own copy (`<prefix>_r<run>_test`, HOTELIA_TEST_RUN set by the Vitest config),
 * so parallel projects and parallel runs never wipe each other's data. The server comes from
 * TEST_DATABASE_URL, otherwise DATABASE_URL; only the database name is replaced.
 */
export function testDatabaseUrl(name: string): string | undefined {
  assertTestName(name);
  const base = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
  if (!base) return undefined;
  const run = process.env.HOTELIA_TEST_RUN;
  const url = new URL(base);
  url.pathname = `/${run ? name.replace(/_test$/, `_r${run}_test`) : name}`;
  return url.toString();
}

/** Vitest globalSetup teardown: drops the databases created by this run. */
export async function dropRunDatabases(env: Record<string, string | undefined>): Promise<void> {
  const run = env.HOTELIA_TEST_RUN;
  const base = env.TEST_DATABASE_URL || env.DATABASE_URL;
  if (!run || !/^\d+$/.test(run) || !base) return;
  const admin = new URL(base);
  admin.pathname = '/postgres';
  const sql = postgres(admin.toString(), { max: 1, connect_timeout: 2, onnotice: () => undefined });
  try {
    const rows = await sql<{ datname: string }[]>`
      select datname from pg_database where datname like ${`%\\_r${run}\\_test`}`;
    for (const { datname } of rows) {
      assertTestName(datname);
      await sql.unsafe(`drop database if exists "${datname}" with (force)`);
    }
  } catch {
    // Postgres unreachable: nothing was created.
  } finally {
    await sql.end({ timeout: 1 });
  }
}

/** Creates the test database if missing (the Docker and CI users are superusers). */
export async function ensureTestDatabase(url: string): Promise<boolean> {
  const target = new URL(url);
  const name = target.pathname.slice(1);
  assertTestName(name);
  const admin = new URL(url);
  admin.pathname = '/postgres';
  const sql = postgres(admin.toString(), {
    max: 1,
    connect_timeout: 2,
    onnotice: () => undefined,
  });
  try {
    const exists = await sql`select 1 from pg_database where datname = ${name}`;
    if (exists.length === 0) await sql.unsafe(`create database "${name}"`);
    return true;
  } catch {
    return false;
  } finally {
    await sql.end({ timeout: 1 });
  }
}

/** Drops every table of the test database. Refuses any database whose name does not end in _test. */
export async function resetTestDatabase(url: string): Promise<void> {
  assertTestName(new URL(url).pathname.slice(1));
  const sql = postgres(url, { max: 1, onnotice: () => undefined });
  try {
    await sql.unsafe('drop schema if exists drizzle cascade');
    await sql.unsafe('drop schema if exists public cascade');
    await sql.unsafe('create schema public');
  } finally {
    await sql.end({ timeout: 1 });
  }
}

/**
 * Resolves, creates and checks the test database. Returns undefined when Postgres is
 * unreachable locally (tests are then skipped with a warning) and throws in CI.
 */
export async function prepareTestDatabase(name: string): Promise<string | undefined> {
  const url = testDatabaseUrl(name);
  const ready = url !== undefined && (await ensureTestDatabase(url));
  if (ready) return url;
  if (process.env.CI) {
    throw new Error(
      `Integration tests need Postgres in CI: set DATABASE_URL or TEST_DATABASE_URL (database ${name})`,
    );
  }
  console.warn(
    `[${name}] Postgres unreachable: integration tests skipped. Run \`docker compose up -d\`.`,
  );
  return undefined;
}

function assertTestName(name: string): void {
  if (!/^[a-z0-9_]+_test$/.test(name)) {
    throw new Error(`Refusing test database "${name}": the name must match [a-z0-9_]+_test`);
  }
}
