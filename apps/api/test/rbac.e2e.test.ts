import { createDatabase, hotels, users } from '@hotelia/db';
import { HOTELS, OWNER_PORTFOLIO } from '@hotelia/fixtures/catalog';
import type { INestApplication } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { login, prepareDatabase, startApp, testConfig, type DemoRole } from './helpers.js';

const databaseUrl = await prepareDatabase();

describe.skipIf(!databaseUrl)('role-based access (RBAC)', () => {
  let app: INestApplication;
  const tokens = {} as Record<DemoRole, string>;
  const get = (path: string, role: DemoRole) =>
    request(app.getHttpServer()).get(path).set('Authorization', `Bearer ${tokens[role]}`);

  beforeAll(async () => {
    app = await startApp(testConfig(databaseUrl ?? ''));
    for (const role of ['staff', 'gm', 'owner', 'admin'] as const) {
      tokens[role] = (await login(app, role)).accessToken;
    }
  });
  afterAll(async () => {
    await app?.close();
  });

  it('GET /admin/users is reserved to admin', async () => {
    const res = await get('/admin/users', 'admin').expect(200);
    expect(res.body).toHaveLength(5);
    expect(res.body[0]).not.toHaveProperty('passwordHash');
    for (const role of ['staff', 'gm', 'owner'] as const) {
      const denied = await get('/admin/users', role).expect(403);
      expect(denied.body).toMatchObject({ statusCode: 403, error: 'Forbidden' });
    }
  });

  it('GET /admin/users without token is 401, not 403', async () => {
    await request(app.getHttpServer()).get('/admin/users').expect(401);
  });

  it('GET /hotels is scoped: own hotel for staff and gm, portfolio for owner, all for admin', async () => {
    const codes = async (role: DemoRole) =>
      ((await get('/hotels', role).expect(200)).body as { code: string }[])
        .map((h) => h.code)
        .sort();
    expect(await codes('staff')).toEqual(['AUR-LYS-01']);
    expect(await codes('gm')).toEqual(['AUR-LYS-01']);
    expect(await codes('owner')).toEqual([...OWNER_PORTFOLIO].sort());
    expect(await codes('admin')).toEqual(HOTELS.map((h) => h.code).sort());
  });

  it('GET /me reads role and hotel from the database, not from the token', async () => {
    // Léa moves to the other hotel while her access token still says AUR-LYS-01.
    const database = createDatabase(databaseUrl ?? '', { max: 1 });
    try {
      const [target] = await database.db.select().from(hotels).where(eq(hotels.code, 'AUR-LYS-02'));
      const [previous] = await database.db
        .select()
        .from(users)
        .where(eq(users.email, 'lea@hotelia.example'));
      await database.db
        .update(users)
        .set({ hotelId: target?.id ?? null })
        .where(eq(users.email, 'lea@hotelia.example'));
      try {
        const me = await get('/me', 'staff').expect(200);
        expect(me.body.hotelId).toBe(target?.id);
        expect(me.body.hotels.map((h: { code: string }) => h.code)).toEqual(['AUR-LYS-02']);
      } finally {
        await database.db
          .update(users)
          .set({ hotelId: previous?.hotelId ?? null })
          .where(eq(users.email, 'lea@hotelia.example'));
      }
    } finally {
      await database.close();
    }
  });

  it('GET /me lists the same hotels as GET /hotels', async () => {
    const me = await get('/me', 'owner').expect(200);
    expect(me.body.hotels).toHaveLength(OWNER_PORTFOLIO.length);
    expect(me.body).toMatchObject({ role: 'owner', hotelId: null });
  });
});
