import 'reflect-metadata';
import { Controller, Get, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createLocalJWKSet, generateKeyPair, SignJWT } from 'jose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AuthContext } from '@hotelia/shared';
import { CurrentUser, JwtVerifier, Public, Roles, ServiceKitModule } from '../src/index.js';
import { HOTEL, signAccessToken, testKeys, USER } from './helpers.js';

/** Access token checks of every service (spec 001, research R3; FR-002). */
describe('JwtVerifier', () => {
  let keys: Awaited<ReturnType<typeof testKeys>>;
  let verifier: JwtVerifier;

  beforeAll(async () => {
    keys = await testKeys();
    verifier = new JwtVerifier(createLocalJWKSet(keys.jwks));
  });

  it('returns the auth context of a valid ES256 token', async () => {
    const token = await signAccessToken({ key: keys.privateKey, kid: keys.kid });
    expect(await verifier.verify(token)).toEqual({
      id: USER,
      role: 'staff',
      hotelIds: [HOTEL],
      brands: ['AUR'],
    } satisfies AuthContext);
  });

  it('rejects an expired token', async () => {
    const token = await signAccessToken({ key: keys.privateKey, kid: keys.kid, expiresIn: -10 });
    expect(await verifier.verify(token)).toBeUndefined();
  });

  it('rejects a token signed by another key, or with an unknown kid', async () => {
    const other = await testKeys();
    expect(
      await verifier.verify(await signAccessToken({ key: other.privateKey, kid: keys.kid })),
    ).toBeUndefined();
    expect(
      await verifier.verify(await signAccessToken({ key: keys.privateKey, kid: 'unknown' })),
    ).toBeUndefined();
  });

  it('rejects an HS256 token and a token whose claims break the rules', async () => {
    const secret = new TextEncoder().encode('x'.repeat(48));
    const hs256 = await new SignJWT({ role: 'admin', hotelIds: [], brands: [] })
      .setProtectedHeader({ alg: 'HS256', kid: keys.kid })
      .setSubject(USER)
      .setIssuedAt()
      .setExpirationTime('15m')
      .sign(secret);
    expect(await verifier.verify(hs256)).toBeUndefined();

    const staffWithoutHotel = await signAccessToken({
      key: keys.privateKey,
      kid: keys.kid,
      claims: { hotelIds: [] },
    });
    expect(await verifier.verify(staffWithoutHotel)).toBeUndefined();
  });

  it('rejects garbage', async () => {
    expect(await verifier.verify('not-a-jwt')).toBeUndefined();
    expect(await verifier.verify('')).toBeUndefined();
  });
});

@Controller()
class ProbeController {
  @Public()
  @Get('open')
  open() {
    return { ok: true };
  }

  @Get('me')
  me(@CurrentUser() user: AuthContext) {
    return user;
  }

  @Roles('admin')
  @Get('admin-only')
  adminOnly() {
    return { ok: true };
  }
}

describe('guards (global)', () => {
  let app: INestApplication;
  let keys: Awaited<ReturnType<typeof testKeys>>;

  beforeAll(async () => {
    keys = await testKeys();
    const moduleRef = await Test.createTestingModule({
      imports: [
        ServiceKitModule.forRoot({
          service: 'probe',
          verifier: new JwtVerifier(createLocalJWKSet(keys.jwks)),
          healthChecks: {},
        }),
      ],
      controllers: [ProbeController],
    }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    await app.init();
  });

  afterAll(() => app?.close());

  it('lets a public route through without a token', async () => {
    await request(app.getHttpServer()).get('/open').expect(200, { ok: true });
  });

  it('answers 401 without a token or with a bad one, in the shared error format', async () => {
    const res = await request(app.getHttpServer()).get('/me').expect(401);
    expect(res.body).toMatchObject({ statusCode: 401, error: 'Unauthorized' });
    await request(app.getHttpServer()).get('/me').set('Authorization', 'Bearer nope').expect(401);
  });

  it('gives the route the caller from a valid token (scheme is case-insensitive)', async () => {
    const token = await signAccessToken({ key: keys.privateKey, kid: keys.kid });
    const res = await request(app.getHttpServer())
      .get('/me')
      .set('Authorization', `bearer ${token}`)
      .expect(200);
    expect(res.body).toMatchObject({ id: USER, role: 'staff' });
  });

  it('answers 403 when the role is not allowed', async () => {
    const token = await signAccessToken({ key: keys.privateKey, kid: keys.kid });
    await request(app.getHttpServer())
      .get('/admin-only')
      .set('Authorization', `Bearer ${token}`)
      .expect(403);
    const admin = await signAccessToken({
      key: keys.privateKey,
      kid: keys.kid,
      claims: { role: 'admin', hotelIds: [], brands: [] },
    });
    await request(app.getHttpServer())
      .get('/admin-only')
      .set('Authorization', `Bearer ${admin}`)
      .expect(200);
  });
});

describe('remote JWKS', () => {
  it('builds a verifier from a JWKS URL', async () => {
    const { publicKey } = await generateKeyPair('ES256');
    expect(publicKey).toBeDefined();
    const verifier = JwtVerifier.fromJwksUrl('http://127.0.0.1:1/.well-known/jwks.json');
    // Unreachable JWKS: the token is refused, never accepted by default.
    expect(await verifier.verify('a.b.c')).toBeUndefined();
  });
});
