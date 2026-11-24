import postgres from 'postgres';

/**
 * Integration tests use an isolated database (`hotelia_test`, created by
 * docker/postgres/init), never the development one: TEST_DATABASE_URL if set, otherwise
 * DATABASE_URL with its database name replaced by `hotelia_test`.
 */
export function testDatabaseUrl(): string | undefined {
  const explicit = process.env.TEST_DATABASE_URL;
  if (explicit) return explicit;
  const base = process.env.DATABASE_URL;
  if (!base) return undefined;
  const url = new URL(base);
  url.pathname = '/hotelia_test';
  return url.toString();
}

export async function isReachable(url: string): Promise<boolean> {
  const sql = postgres(url, { max: 1, connect_timeout: 2, onnotice: () => undefined });
  try {
    await sql`select 1`;
    return true;
  } catch {
    return false;
  } finally {
    await sql.end({ timeout: 1 });
  }
}

/** Drops everything in the test database. Refuses any database whose name does not end in _test. */
export async function resetTestDatabase(url: string): Promise<void> {
  const name = new URL(url).pathname.slice(1);
  if (!name.endsWith('_test')) {
    throw new Error(`Refusing to reset "${name}": only databases ending in _test can be reset`);
  }
  const sql = postgres(url, { max: 1, onnotice: () => undefined });
  try {
    await sql.unsafe('drop schema if exists drizzle cascade');
    await sql.unsafe('drop schema if exists public cascade');
    await sql.unsafe('create schema public');
  } finally {
    await sql.end({ timeout: 1 });
  }
}
