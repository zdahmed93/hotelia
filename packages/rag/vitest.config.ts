import { defineProject } from 'vitest/config';
import { qdrantTestEnv } from '../../tooling/vitest-db-env.js';

export default defineProject({
  test: {
    name: 'rag',
    environment: 'node',
    include: ['test/**/*.test.ts'],
    env: qdrantTestEnv(),
    testTimeout: 60_000,
  },
});
