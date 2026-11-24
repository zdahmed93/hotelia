import { defineProject } from 'vitest/config';
import { databaseTestEnv } from '../../tooling/vitest-db-env.js';

export default defineProject({
  test: {
    name: 'db',
    environment: 'node',
    include: ['test/**/*.test.ts'],
    env: databaseTestEnv(),
    // Integration tests share one database: run files one at a time.
    fileParallelism: false,
  },
});
