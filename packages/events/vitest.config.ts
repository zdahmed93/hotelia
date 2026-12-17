import { defineProject } from 'vitest/config';
import { kafkaTestEnv } from '../../tooling/vitest-db-env.js';

export default defineProject({
  test: {
    name: 'events',
    environment: 'node',
    include: ['test/**/*.test.ts'],
    env: kafkaTestEnv(),
    globalSetup: ['test/global-setup.ts'],
    // The integration test shares one database and one broker: run files one at a time.
    fileParallelism: false,
    // Kafka group joins take a few seconds.
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
