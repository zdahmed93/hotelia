import { defineProject } from 'vitest/config';
import { databaseTestEnv } from '../../tooling/vitest-db-env.js';

export default defineProject({
  test: {
    name: 'api',
    environment: 'node',
    include: ['test/**/*.test.ts'],
    env: databaseTestEnv(),
    globalSetup: ['test/global-setup.ts'],
    // The e2e files share one test database (hotelia_api_test): run them one at a time.
    fileParallelism: false,
  },
});
