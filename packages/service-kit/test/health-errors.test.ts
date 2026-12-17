import 'reflect-metadata';
import {
  Controller,
  Get,
  HttpException,
  NotFoundException,
  type INestApplication,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createLocalJWKSet } from 'jose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { JwtVerifier, Public, ServiceKitModule } from '../src/index.js';
import { testKeys } from './helpers.js';

@Controller('boom')
class BoomController {
  @Public()
  @Get('missing')
  missing() {
    throw new NotFoundException('No such thing');
  }

  @Public()
  @Get('crash')
  crash() {
    throw new Error('database password is hunter2');
  }

  @Public()
  @Get('throttled')
  throttled() {
    throw new HttpException('slow down', 429);
  }
}

async function appWith(healthChecks: Record<string, () => Promise<void>>) {
  const keys = await testKeys();
  const moduleRef = await Test.createTestingModule({
    imports: [
      ServiceKitModule.forRoot({
        service: 'probe',
        verifier: new JwtVerifier(createLocalJWKSet(keys.jwks)),
        healthChecks,
      }),
    ],
    controllers: [BoomController],
  }).compile();
  const app = moduleRef.createNestApplication({ logger: false });
  await app.init();
  return app;
}

describe('GET /health', () => {
  let up: INestApplication;
  let down: INestApplication;

  beforeAll(async () => {
    up = await appWith({ database: async () => {}, kafka: async () => {} });
    down = await appWith({
      database: async () => {},
      kafka: () => Promise.reject(new Error('broker down')),
    });
  });

  afterAll(async () => {
    await up?.close();
    await down?.close();
  });

  it('answers 200 with every check up, without a token', async () => {
    await request(up.getHttpServer())
      .get('/health')
      .expect(200, { status: 'ok', service: 'probe', checks: { database: 'up', kafka: 'up' } });
  });

  it('answers 503 and names the failing check, without internal details', async () => {
    const res = await request(down.getHttpServer()).get('/health').expect(503);
    expect(res.body).toMatchObject({ statusCode: 503, message: 'Unavailable: kafka' });
    expect(JSON.stringify(res.body)).not.toContain('broker down');
  });
});

describe('error format', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await appWith({});
  });

  afterAll(() => app?.close());

  it('keeps the message of a client error', async () => {
    const res = await request(app.getHttpServer()).get('/boom/missing').expect(404);
    expect(res.body).toEqual({ statusCode: 404, error: 'Not Found', message: 'No such thing' });
  });

  it('never leaks an internal error', async () => {
    const res = await request(app.getHttpServer()).get('/boom/crash').expect(500);
    expect(res.body).toEqual({
      statusCode: 500,
      error: 'Internal Server Error',
      message: 'Internal server error',
    });
  });

  it('uses the generic message for 429', async () => {
    const res = await request(app.getHttpServer()).get('/boom/throttled').expect(429);
    expect(res.body.message).toBe('Too many attempts, try again later');
  });
});
