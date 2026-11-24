import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createDatabase,
  DEMO_ACCOUNTS,
  hotels,
  ownerHotels,
  refreshTokens,
  runMigrations,
  seedDemoData,
  users,
  verifyPassword,
  type Database,
} from '../src/index.js';
import { isReachable, resetTestDatabase, testDatabaseUrl } from './helpers.js';

const url = testDatabaseUrl();
const reachable = url !== undefined && (await isReachable(url));

if (!reachable && process.env.CI) {
  throw new Error(
    'Integration tests need Postgres in CI: set DATABASE_URL or TEST_DATABASE_URL (service container)',
  );
}
if (!reachable) {
  console.warn(
    '[db] Postgres test database unreachable: integration tests skipped. Run `docker compose up -d`.',
  );
}

const DEMO_PASSWORD = 'test-demo-password';

/** Matches a query rejected by Postgres because of the named constraint. */
const violates = (constraint: string) => ({
  cause: expect.objectContaining({ constraint_name: constraint }),
});

describe.skipIf(!reachable)('database schema, migrations and demo seed', () => {
  let database: Database;

  beforeAll(async () => {
    if (!url) throw new Error('unreachable');
    await resetTestDatabase(url);
    await runMigrations(url);
    database = createDatabase(url);
  });

  afterAll(async () => {
    await database?.close();
  });

  it('migrations are idempotent', async () => {
    if (!url) throw new Error('unreachable');
    await expect(runMigrations(url)).resolves.toBeUndefined();
  });

  it('seeds the 4 demo accounts with their roles', async () => {
    await seedDemoData(database.db, { password: DEMO_PASSWORD });
    const rows = await database.db.select().from(users);
    expect(rows.map((u) => [u.email, u.role]).sort()).toEqual(
      DEMO_ACCOUNTS.map((a) => [a.email, a.role]).sort(),
    );
    expect(DEMO_ACCOUNTS.map((a) => a.role).sort()).toEqual(['admin', 'gm', 'owner', 'staff']);
  });

  it('stores argon2 hashes that verify against the demo password only', async () => {
    const [lea] = await database.db
      .select()
      .from(users)
      .where(eq(users.email, 'lea@hotelia.example'));
    expect(lea?.passwordHash).toMatch(/^\$argon2id\$/);
    await expect(verifyPassword(lea?.passwordHash ?? '', DEMO_PASSWORD)).resolves.toBe(true);
    await expect(verifyPassword(lea?.passwordHash ?? '', 'wrong')).resolves.toBe(false);
  });

  it('attaches staff and gm to a hotel, and the owner to her portfolio', async () => {
    const all = await database.db.select().from(users);
    const byRole = Object.fromEntries(all.map((u) => [u.role, u]));
    expect(byRole.staff?.hotelId).toBeTruthy();
    expect(byRole.gm?.hotelId).toBe(byRole.staff?.hotelId);
    expect(byRole.owner?.hotelId).toBeNull();
    expect(byRole.admin?.hotelId).toBeNull();
    const portfolio = await database.db
      .select()
      .from(ownerHotels)
      .where(eq(ownerHotels.ownerId, byRole.owner?.id ?? ''));
    expect(portfolio.length).toBe(2);
  });

  it('seeding twice changes nothing (idempotent)', async () => {
    const count = async (): Promise<number[]> => [
      (await database.db.select().from(hotels)).length,
      (await database.db.select().from(users)).length,
      (await database.db.select().from(ownerHotels)).length,
    ];
    const before = await count();
    await seedDemoData(database.db, { password: DEMO_PASSWORD });
    expect(await count()).toEqual(before);
  });

  it('rejects a staff or gm account without hotel, and an owner attached to a hotel', async () => {
    const insert = (role: 'staff' | 'gm' | 'owner', hotelId: string | null) =>
      database.db.insert(users).values({
        email: `${role}-${Math.random()}@hotelia.example`,
        displayName: 'Invalid',
        role,
        hotelId,
        passwordHash: 'x',
      });
    await expect(insert('staff', null)).rejects.toMatchObject(violates('users_hotel_matches_role'));
    await expect(insert('gm', null)).rejects.toMatchObject(violates('users_hotel_matches_role'));
    const [hotel] = await database.db.select().from(hotels).limit(1);
    await expect(insert('owner', hotel?.id ?? null)).rejects.toMatchObject(
      violates('users_hotel_matches_role'),
    );
  });

  it('enforces lower-case, unique e-mails (so uniqueness is case-insensitive)', async () => {
    const insert = (email: string) =>
      database.db.insert(users).values({
        email,
        displayName: 'Duplicate',
        role: 'admin',
        hotelId: null,
        passwordHash: 'x',
      });
    await expect(insert('LEA@hotelia.example')).rejects.toMatchObject(
      violates('users_email_lower_case'),
    );
    await expect(insert('lea@hotelia.example')).rejects.toMatchObject(
      violates('users_email_unique'),
    );
  });

  it('stores refresh tokens by unique hash and deletes them with their user', async () => {
    const [admin] = await database.db
      .select()
      .from(users)
      .where(eq(users.email, 'admin@hotelia.example'));
    if (!admin) throw new Error('admin missing');
    const familyId = crypto.randomUUID();
    const token = {
      userId: admin.id,
      familyId,
      tokenHash: 'a'.repeat(64),
      client: 'web' as const,
      expiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000),
    };
    await database.db.insert(refreshTokens).values(token);
    await expect(database.db.insert(refreshTokens).values(token)).rejects.toMatchObject(
      violates('refresh_tokens_token_hash_unique'),
    );

    // A throwaway user to check the cascade without touching the demo accounts.
    const [temp] = await database.db
      .insert(users)
      .values({
        email: 'temp@hotelia.example',
        displayName: 'Temp',
        role: 'admin',
        hotelId: null,
        passwordHash: 'x',
      })
      .returning();
    if (!temp) throw new Error('insert failed');
    await database.db
      .insert(refreshTokens)
      .values({ ...token, userId: temp.id, tokenHash: 'b'.repeat(64) });
    await database.db.delete(users).where(eq(users.id, temp.id));
    const left = await database.db.execute(
      sql`select count(*)::int as n from refresh_tokens where user_id = ${temp.id}`,
    );
    expect(left[0]?.n).toBe(0);
  });
});
