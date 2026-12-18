import { defineProject } from 'vitest/config';

export default defineProject({
  test: { name: 'distribution', environment: 'node', include: ['test/**/*.test.ts'] },
});
