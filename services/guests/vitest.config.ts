import { defineProject } from 'vitest/config';

export default defineProject({
  test: { name: 'guests', environment: 'node', include: ['test/**/*.test.ts'] },
});
