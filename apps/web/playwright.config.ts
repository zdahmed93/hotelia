import { defineConfig, devices } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';

// Local only (not in CI): needs Postgres up, migrated and seeded (pnpm db:migrate && pnpm db:seed).
// The demo password comes from the root .env, like the seed.
const rootEnv = path.resolve(process.cwd(), '../../.env');
const env = existsSync(rootEnv) ? parseEnv(readFileSync(rootEnv, 'utf8')) : {};
process.env.E2E_DEMO_PASSWORD ??= env.DEMO_PASSWORD ?? 'hotelia-demo';

// Optional pause between browser actions, in ms, to watch a headed run:
// E2E_SLOW_MO=500 pnpm e2e --headed
const slowMo = Number(process.env.E2E_SLOW_MO ?? 0) || 0;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'retain-on-failure',
    launchOptions: { slowMo },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'pnpm --filter @hotelia/api start',
      url: 'http://localhost:4000/health',
      reuseExistingServer: true,
      timeout: 60_000,
    },
    {
      command: 'pnpm --filter @hotelia/web dev',
      url: 'http://localhost:3000/login',
      reuseExistingServer: true,
      timeout: 120_000,
    },
  ],
});
