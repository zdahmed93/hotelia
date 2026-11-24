import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEMO, prepareDatabase, startApp, TEST_DEMO_PASSWORD, testConfig } from './helpers.js';

const databaseUrl = await prepareDatabase();

describe.skipIf(!databaseUrl)('rate limiting on /auth/*', () => {
  let app: INestApplication;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await startApp(
      testConfig(databaseUrl ?? '', {
        AUTH_LOGIN_LIMIT_PER_MIN: '3',
        AUTH_SESSION_LIMIT_PER_MIN: '2',
      }),
    );
  });
  afterAll(async () => {
    await app?.close();
  });

  it('login: the attempt after the limit gets 429, wrong passwords included', async () => {
    for (let i = 0; i < 3; i++) {
      await http().post('/auth/login').send({ email: DEMO.gm, password: 'wrong' }).expect(401);
    }
    const blocked = await http()
      .post('/auth/login')
      .send({ email: DEMO.gm, password: TEST_DEMO_PASSWORD })
      .expect(429);
    expect(blocked.body).toMatchObject({ statusCode: 429, error: 'Too Many Requests' });
    expect(blocked.headers['retry-after']).toBeDefined();
  });

  it('refresh and logout have their own limit (per route), separate from login', async () => {
    // The login bucket of this IP is exhausted (previous test), refresh still answers.
    await http().post('/auth/refresh').expect(401);
    await http().post('/auth/refresh').expect(401);
    await http().post('/auth/refresh').expect(429);
    await http().post('/auth/logout').expect(204);
  });

  it('routes outside /auth are not throttled', async () => {
    for (let i = 0; i < 5; i++) await http().get('/health').expect(200);
  });

  it('the client IP comes from X-Forwarded-For only when the proxy is local (Next.js rewrite)', async () => {
    // Behind the Next.js rewrite every request comes from 127.0.0.1: without trust proxy, all
    // users would share one bucket. Another client IP has its own fresh bucket.
    await http()
      .post('/auth/login')
      .set('X-Forwarded-For', '203.0.113.7')
      .send({ email: DEMO.gm, password: TEST_DEMO_PASSWORD })
      .expect(200);
  });
});
