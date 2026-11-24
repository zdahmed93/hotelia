import { defineProject } from 'vitest/config';

// Unit tests never reach the network. The shared provider contract test calls real providers
// only through `pnpm --filter @hotelia/llm test:contract` (which sets LLM_CONTRACT_LIVE=1 and
// loads the root .env); otherwise it runs against the fake provider and replay mode.
export default defineProject({
  test: {
    name: 'llm',
    environment: 'node',
    include: ['test/**/*.test.ts'],
  },
});
