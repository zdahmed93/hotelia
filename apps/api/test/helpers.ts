import { createDatabase, runMigrations, seedDemoData } from '@hotelia/db';
import { prepareTestDatabase, resetTestDatabase } from '@hotelia/db/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createApp } from '../src/app.factory.js';
import { loadApiConfig, type ApiConfig } from '../src/config.js';

export const TEST_DEMO_PASSWORD = 'test-demo-password';

/** Fixed test secrets (never the developer's real ones). */
export const TEST_SECRETS = {
  JWT_ACCESS_SECRET: 'test-access-secret-0123456789abcdef0123456789',
  JWT_REFRESH_SECRET: 'test-refresh-secret-0123456789abcdef012345678',
} as const;

export const DEMO = {
  staff: 'lea@hotelia.example',
  gm: 'marc@hotelia.example',
  owner: 'sophie@hotelia.example',
  admin: 'admin@hotelia.example',
} as const;

export type DemoRole = keyof typeof DEMO;

/** Prepared once per test file: migrated and seeded `hotelia_api_test` database. */
export async function prepareDatabase(): Promise<string | undefined> {
  const url = await prepareTestDatabase('hotelia_api_test');
  if (!url) return undefined;
  await resetTestDatabase(url);
  await runMigrations(url);
  const database = createDatabase(url, { max: 1 });
  try {
    await seedDemoData(database.db, { password: TEST_DEMO_PASSWORD });
  } finally {
    await database.close();
  }
  return url;
}

export function testConfig(databaseUrl: string, env: Record<string, string> = {}): ApiConfig {
  return loadApiConfig({
    DATABASE_URL: databaseUrl,
    ...TEST_SECRETS,
    // High limits by default; the throttling test sets its own.
    AUTH_LOGIN_LIMIT_PER_MIN: '1000',
    AUTH_LOGIN_IP_LIMIT_PER_MIN: '1000',
    AUTH_SESSION_LIMIT_PER_MIN: '1000',
    // Theft detection right away by default; the grace period has its own test.
    AUTH_REFRESH_REUSE_GRACE_SECONDS: '0',
    ...env,
  });
}

export async function startApp(config: ApiConfig): Promise<INestApplication> {
  const app = await createApp(config, { logger: false });
  await app.init();
  return app;
}

export async function login(
  app: INestApplication,
  role: DemoRole,
  client: 'web' | 'mobile' = 'mobile',
): Promise<{ accessToken: string; refreshToken?: string; cookie?: string }> {
  const res = await request(app.getHttpServer())
    .post('/auth/login')
    .send({ email: DEMO[role], password: TEST_DEMO_PASSWORD, client })
    .expect(200);
  const body = res.body as { accessToken: string; refreshToken?: string };
  return {
    accessToken: body.accessToken,
    ...(body.refreshToken ? { refreshToken: body.refreshToken } : {}),
    ...(refreshCookie(res) ? { cookie: refreshCookie(res) } : {}),
  };
}

/** The `hotelia_refresh=...` pair from a response's Set-Cookie, if any. */
export function refreshCookie(res: request.Response): string | undefined {
  const raw = res.headers['set-cookie'] as unknown;
  const cookies = Array.isArray(raw) ? (raw as string[]) : typeof raw === 'string' ? [raw] : [];
  const cookie = cookies.find((c) => c.startsWith('hotelia_refresh='));
  return cookie?.split(';')[0];
}

export function setCookieHeader(res: request.Response): string {
  const raw = res.headers['set-cookie'] as unknown;
  return (Array.isArray(raw) ? (raw as string[]) : [String(raw ?? '')]).join('\n');
}
