import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DEMO,
  login,
  prepareDatabase,
  refreshCookie,
  setCookieHeader,
  startApp,
  TEST_DEMO_PASSWORD,
  TEST_SECRETS,
  testConfig,
} from './helpers.js';

const databaseUrl = await prepareDatabase();

describe.skipIf(!databaseUrl)('authentication', () => {
  let app: INestApplication;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await startApp(testConfig(databaseUrl ?? ''));
  });
  afterAll(async () => {
    await app?.close();
  });

  it('GET /health is public and checks the database', async () => {
    await http().get('/health').expect(200, { status: 'ok', database: 'up' });
  });

  describe('login', () => {
    it.each(Object.entries(DEMO))('the %s demo account can sign in', async (role, email) => {
      const res = await http()
        .post('/auth/login')
        .send({ email, password: TEST_DEMO_PASSWORD, client: 'mobile' })
        .expect(200);
      expect(res.body).toMatchObject({
        tokenType: 'Bearer',
        expiresIn: 900,
        user: { email, role },
      });
      expect(typeof res.body.accessToken).toBe('string');
    });

    it('web: refresh token only in an httpOnly, SameSite=Lax cookie scoped to /api/auth', async () => {
      const res = await http()
        .post('/auth/login')
        .send({ email: DEMO.gm, password: TEST_DEMO_PASSWORD })
        .expect(200);
      expect(res.body.refreshToken).toBeUndefined();
      const header = setCookieHeader(res);
      expect(header).toMatch(/hotelia_refresh=[\w-]{20,}/);
      expect(header).toMatch(/HttpOnly/i);
      expect(header).toMatch(/SameSite=Lax/i);
      expect(header).toMatch(/Path=\/api\/auth/);
      expect(header).toMatch(/Max-Age=604800/);
    });

    it('mobile: refresh token in the body, no cookie', async () => {
      const res = await http()
        .post('/auth/login')
        .send({ email: DEMO.staff, password: TEST_DEMO_PASSWORD, client: 'mobile' })
        .expect(200);
      expect(res.body.refreshToken).toMatch(/^[\w-]{20,}$/);
      expect(refreshCookie(res)).toBeUndefined();
    });

    it('accepts the e-mail in any case', async () => {
      await http()
        .post('/auth/login')
        .send({ email: 'Marc@Hotelia.Example', password: TEST_DEMO_PASSWORD })
        .expect(200);
    });

    it('same 401 for a wrong password and an unknown account (no user enumeration)', async () => {
      const wrong = await http()
        .post('/auth/login')
        .send({ email: DEMO.gm, password: 'wrong-password' })
        .expect(401);
      const unknown = await http()
        .post('/auth/login')
        .send({ email: 'nobody@hotelia.example', password: 'wrong-password' })
        .expect(401);
      expect(wrong.body).toEqual(unknown.body);
      expect(wrong.body).toMatchObject({ statusCode: 401, message: 'Invalid e-mail or password' });
    });

    it('400 with validation issues for a malformed body', async () => {
      const res = await http().post('/auth/login').send({ email: 'nope' }).expect(400);
      expect(res.body.statusCode).toBe(400);
      expect(res.body.issues).toEqual(
        expect.arrayContaining([expect.objectContaining({ path: 'email' })]),
      );
    });
  });

  describe('request bodies', () => {
    it('login only accepts JSON: an HTML form post (login CSRF) opens no session', async () => {
      const res = await http()
        .post('/auth/login')
        .type('form')
        .send({ email: DEMO.gm, password: TEST_DEMO_PASSWORD })
        .expect(400);
      expect(res.headers['set-cookie']).toBeUndefined();
    });

    it('malformed JSON is a 400 and an oversized body a 413, never a 500', async () => {
      const malformed = await http()
        .post('/auth/login')
        .set('Content-Type', 'application/json')
        .send('{"email": ')
        .expect(400);
      expect(malformed.body).toMatchObject({ statusCode: 400, error: 'Bad Request' });
      const huge = await http()
        .post('/auth/login')
        .send({ email: DEMO.gm, password: 'x'.repeat(200_000) })
        .expect(413);
      expect(huge.body).toMatchObject({ statusCode: 413, error: 'Payload Too Large' });
    });
  });

  describe('access token', () => {
    it('the bearer scheme is case-insensitive (RFC 7235)', async () => {
      const { accessToken } = await login(app, 'gm');
      await http().get('/me').set('Authorization', `bearer ${accessToken}`).expect(200);
    });

    it('GET /me requires a bearer token', async () => {
      await http().get('/me').expect(401);
      await http().get('/me').set('Authorization', 'Bearer not-a-jwt').expect(401);
    });

    it('GET /me returns the signed-in user', async () => {
      const { accessToken } = await login(app, 'staff');
      const res = await http().get('/me').set('Authorization', `Bearer ${accessToken}`).expect(200);
      expect(res.body).toMatchObject({ email: DEMO.staff, role: 'staff', displayName: 'Léa' });
      expect(res.body.hotels).toHaveLength(1);
    });

    it('rejects an expired token and a token signed with another secret', async () => {
      const { accessToken } = await login(app, 'gm');
      const jwt = new JwtService();
      const payload = jwt.decode<Record<string, unknown>>(accessToken);
      const claims = { sub: payload.sub, role: payload.role, hotelId: payload.hotelId };
      const options = { issuer: 'hotelia-api', audience: 'hotelia' } as const;
      const expired = jwt.sign(
        { ...claims, exp: Math.floor(Date.now() / 1000) - 10 },
        { ...options, secret: TEST_SECRETS.JWT_ACCESS_SECRET },
      );
      const forged = jwt.sign(claims, {
        ...options,
        secret: 'another-secret-0123456789abcdef0123456789',
        expiresIn: 900,
      });
      // A refresh-secret-signed token must not work as an access token either.
      const wrongKey = jwt.sign(claims, {
        ...options,
        secret: TEST_SECRETS.JWT_REFRESH_SECRET,
        expiresIn: 900,
      });
      for (const token of [expired, forged, wrongKey]) {
        await http().get('/me').set('Authorization', `Bearer ${token}`).expect(401);
      }
    });
  });

  describe('refresh token rotation', () => {
    it('web: the cookie is rotated and the previous one is single-use', async () => {
      const { cookie } = await login(app, 'gm', 'web');
      const first = await http()
        .post('/auth/refresh')
        .set('Cookie', cookie ?? '')
        .expect(200);
      const rotated = refreshCookie(first);
      expect(rotated).toBeDefined();
      expect(rotated).not.toBe(cookie);
      expect(first.body.refreshToken).toBeUndefined();
      await http().get('/me').set('Authorization', `Bearer ${first.body.accessToken}`).expect(200);
      // The rotated token keeps working.
      const second = await http()
        .post('/auth/refresh')
        .set('Cookie', rotated ?? '')
        .expect(200);
      expect(refreshCookie(second)).toBeDefined();
    });

    it('reusing a rotated token revokes the whole family (theft detection)', async () => {
      const { refreshToken } = await login(app, 'staff', 'mobile');
      const rotated = await http()
        .post('/auth/refresh')
        .send({ client: 'mobile', refreshToken })
        .expect(200);
      const latest = rotated.body.refreshToken as string;
      expect(latest).not.toBe(refreshToken);
      // Replay of the old token: refused, and the legitimate latest token dies with it.
      await http().post('/auth/refresh').send({ client: 'mobile', refreshToken }).expect(401);
      await http()
        .post('/auth/refresh')
        .send({ client: 'mobile', refreshToken: latest })
        .expect(401);
    });

    describe('grace period for concurrent refreshes (two tabs, React strict mode)', () => {
      let graceApp: INestApplication;
      const refreshAs = (userAgent: string, body: object, cookie?: string) => {
        const req = request(graceApp.getHttpServer())
          .post('/auth/refresh')
          .set('User-Agent', userAgent)
          .send(body);
        return cookie ? req.set('Cookie', cookie) : req;
      };

      beforeAll(async () => {
        graceApp = await startApp(
          testConfig(databaseUrl ?? '', { AUTH_REFRESH_REUSE_GRACE_SECONDS: '10' }),
        );
      });
      afterAll(async () => {
        await graceApp?.close();
      });

      it('same client: the duplicate gets 409 and the session survives', async () => {
        const { refreshToken } = await login(graceApp, 'gm', 'mobile');
        const body = { client: 'mobile', refreshToken };
        const winner = await refreshAs('tab', body).expect(200);
        const duplicate = await refreshAs('tab', body).expect(409);
        expect(duplicate.body).toMatchObject({ statusCode: 409, error: 'Conflict' });
        await refreshAs('tab', { client: 'mobile', refreshToken: winner.body.refreshToken }).expect(
          200,
        );
      });

      it('web: the duplicate does not clear the winner cookie', async () => {
        const agent = 'browser-tab';
        const signedIn = await request(graceApp.getHttpServer())
          .post('/auth/login')
          .set('User-Agent', agent)
          .send({ email: DEMO.staff, password: TEST_DEMO_PASSWORD })
          .expect(200);
        const cookie = refreshCookie(signedIn);
        const winner = await refreshAs(agent, {}, cookie).expect(200);
        const duplicate = await refreshAs(agent, {}, cookie).expect(409);
        expect(duplicate.headers['set-cookie']).toBeUndefined();
        await refreshAs(agent, {}, refreshCookie(winner)).expect(200);
      });

      it('another client within the grace period is a theft: the whole session is revoked', async () => {
        const { refreshToken } = await login(graceApp, 'owner', 'mobile');
        const body = { client: 'mobile', refreshToken };
        // The attacker rotates first; the victim (another device) comes right after.
        const attacker = await refreshAs('attacker-device', body).expect(200);
        await refreshAs('victim-phone', body).expect(401);
        await refreshAs('attacker-device', {
          client: 'mobile',
          refreshToken: attacker.body.refreshToken,
        }).expect(401);
      });
    });

    it('concurrent refreshes with the same token: only one wins', async () => {
      const { refreshToken } = await login(app, 'owner', 'mobile');
      const results = await Promise.all(
        [1, 2].map(() => http().post('/auth/refresh').send({ client: 'mobile', refreshToken })),
      );
      expect(results.map((r) => r.status).sort()).toEqual([200, 401]);
    });

    it('401 without a token, with an unknown token, and for a mobile body without token', async () => {
      await http().post('/auth/refresh').expect(401);
      await http()
        .post('/auth/refresh')
        .send({ client: 'mobile', refreshToken: 'unknown-token-value' })
        .expect(401);
      await http().post('/auth/refresh').send({ client: 'mobile' }).expect(400);
    });
  });

  describe('logout', () => {
    it('web: revokes the session and clears the cookie', async () => {
      const { cookie } = await login(app, 'admin', 'web');
      const res = await http()
        .post('/auth/logout')
        .set('Cookie', cookie ?? '')
        .expect(204);
      expect(setCookieHeader(res)).toMatch(/hotelia_refresh=;/);
      await http()
        .post('/auth/refresh')
        .set('Cookie', cookie ?? '')
        .expect(401);
    });

    it('mobile: revokes the session from the body token', async () => {
      const { refreshToken } = await login(app, 'gm', 'mobile');
      await http().post('/auth/logout').send({ client: 'mobile', refreshToken }).expect(204);
      await http().post('/auth/refresh').send({ client: 'mobile', refreshToken }).expect(401);
    });

    it('is idempotent without a session', async () => {
      await http().post('/auth/logout').expect(204);
    });
  });
});
