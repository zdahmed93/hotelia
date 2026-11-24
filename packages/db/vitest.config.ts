import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { defineProject } from 'vitest/config';

// Integration tests need the database URL from the single root .env. Only these two variables
// are passed to the tests (no secret reaches them); the real environment wins (CI).
const rootEnv = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../.env');
const parsed: Record<string, string | undefined> = existsSync(rootEnv)
  ? parseEnv(readFileSync(rootEnv, 'utf8'))
  : {};
const pick = (name: string): Record<string, string> => {
  const value = process.env[name] ?? parsed[name];
  return value ? { [name]: value } : {};
};

export default defineProject({
  test: {
    name: 'db',
    environment: 'node',
    include: ['test/**/*.test.ts'],
    env: { ...pick('DATABASE_URL'), ...pick('TEST_DATABASE_URL') },
    // Integration tests share one database: run files one at a time.
    fileParallelism: false,
  },
});
