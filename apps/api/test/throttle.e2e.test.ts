import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEMO, prepareDatabase, startApp, TEST_DEMO_PASSWORD, testConfig } from './helpers.js';

const databaseUrl = await prepareDatabase();

const LIMITS = {
  AUTH_LOGIN_LIMIT_PER_MIN: '3',
  AUTH_LOGIN_IP_LIMIT_PER_MIN: '6',
  AUTH_SESSION_LIMIT_PER_MIN: '2',
};

/**
 * Behind one trusted proxy that appends the address it saw (Caddy on the VM): the right-most
 * X-Forwarded-For value is the client. Each test uses its own client IP so buckets stay apart.
 */
describe.skipIf(!databaseUrl)('rate limiting on /auth/* (behind one trusted proxy)', () => {
  let app: INestApplication;
  const from = (ip: string) => ({
    login: (email: string, password = 'wrong-password') =>
      request(app.getHttpServer())
        .post('/auth/login')
        .set('X-Forwarded-For', ip)
        .send({ email, password }),
    post: (path: string) => request(app.getHttpServer()).post(path).set('X-Forwarded-For', ip),
  });

  beforeAll(async () => {
    app = await startApp(testConfig(databaseUrl ?? '', { ...LIMITS, API_TRUST_PROXY: '1' }));
  });
  afterAll(async () => {
    await app?.close();
  });

  it('login: per account and IP, the attempt after the limit gets 429 (right password too)', async () => {
    const client = from('203.0.113.1');
    for (let i = 0; i < 3; i++) await client.login(DEMO.gm).expect(401);
    const blocked = await client.login(DEMO.gm, TEST_DEMO_PASSWORD).expect(429);
    expect(blocked.body).toMatchObject({ statusCode: 429, error: 'Too Many Requests' });
    expect(blocked.headers['retry-after']).toBeDefined();
    // The e-mail is normalised: changing its case does not open a new bucket.
    await client.login('MARC@hotelia.example').expect(429);
  });

  it('login: colleagues behind the same IP can still sign in (per-account bucket)', async () => {
    const reception = from('203.0.113.2');
    for (let i = 0; i < 3; i++) await reception.login(DEMO.gm).expect(401);
    await reception.login(DEMO.gm).expect(429);
    await reception.login(DEMO.staff, TEST_DEMO_PASSWORD).expect(200);
  });

  it('login: a wider per-IP limit stops spraying many accounts', async () => {
    const sprayer = from('203.0.113.3');
    for (let i = 0; i < 6; i++) await sprayer.login(`user${i}@hotelia.example`).expect(401);
    await sprayer.login('another@hotelia.example').expect(429);
  });

  it('only the right-most entry counts: a forged left part opens no new bucket', async () => {
    for (let i = 0; i < 3; i++) {
      await from(`198.51.100.${i}, 203.0.113.4`).login(DEMO.owner).expect(401);
    }
    await from('198.51.100.99, 203.0.113.4').login(DEMO.owner).expect(429);
  });

  it('refresh and logout have their own limit (per route), separate from login', async () => {
    const client = from('203.0.113.5');
    await client.post('/auth/refresh').expect(401);
    await client.post('/auth/refresh').expect(401);
    await client.post('/auth/refresh').expect(429);
    await client.post('/auth/logout').expect(204);
  });

  it('routes outside /auth are not throttled', async () => {
    for (let i = 0; i < 8; i++) await request(app.getHttpServer()).get('/health').expect(200);
  });
});

describe.skipIf(!databaseUrl)('default: X-Forwarded-For is ignored', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await startApp(testConfig(databaseUrl ?? '', LIMITS));
  });
  afterAll(async () => {
    await app?.close();
  });

  it('a forged X-Forwarded-For does not bypass the limit (Next.js forwards it unchanged)', async () => {
    const attempt = (i: number) =>
      request(app.getHttpServer())
        .post('/auth/login')
        .set('X-Forwarded-For', `198.51.100.${i}`)
        .send({ email: DEMO.admin, password: 'wrong-password' });
    for (let i = 0; i < 3; i++) await attempt(i).expect(401);
    await attempt(99).expect(429);
  });
});
