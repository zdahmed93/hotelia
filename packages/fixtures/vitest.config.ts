import { defineProject } from 'vitest/config';

export default defineProject({
  test: {
    name: 'fixtures',
    environment: 'node',
    include: ['test/**/*.test.ts'],
    // A full generation takes over a second and some tests run two of them: under a parallel
    // monorepo run the default 5 s is too tight.
    testTimeout: 30_000,
  },
});
