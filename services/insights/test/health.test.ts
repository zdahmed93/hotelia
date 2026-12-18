import 'reflect-metadata';
import { createServiceApp } from '@hotelia/service-kit';
import { createTestAuth } from '@hotelia/service-kit/testing';
import { serviceHealthResponseSchema } from '@hotelia/shared';
import type { INestApplication } from '@nestjs/common';
import { getTableConfig } from 'drizzle-orm/pg-core';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule, SERVICE } from '../src/app.module.js';
import { outbox, processedEvents } from '../src/db/schema.js';

describe(`${SERVICE} skeleton`, () => {
  let app: INestApplication;
  let databaseUp = true;
  let closed = false;

  beforeAll(async () => {
    const auth = await createTestAuth();
    app = await createServiceApp({
      service: SERVICE,
      logger: false,
      module: AppModule.forRoot({
        verifier: auth.verifier,
        database: {
          ping: () => (databaseUp ? Promise.resolve() : Promise.reject(new Error('down'))),
          close: async () => {
            closed = true;
          },
        },
      }),
    });
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    expect(closed).toBe(true);
  });

  it('answers GET /health without a token when its database is up', async () => {
    databaseUp = true;
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(serviceHealthResponseSchema.parse(res.body)).toEqual({
      status: 'ok',
      service: SERVICE,
      checks: { database: 'up' },
    });
  });

  it('answers 503 when its database is down', async () => {
    databaseUp = false;
    await request(app.getHttpServer()).get('/health').expect(503);
  });

  it('declares the event tables in its own schema', () => {
    expect(getTableConfig(outbox).schema).toBe(SERVICE);
    expect(getTableConfig(processedEvents).schema).toBe(SERVICE);
  });
});
