import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

/**
 * Environment for integration tests: only the database server URLs, read from the single root
 * .env (no secret reaches the tests). The real environment wins (CI service container).
 */
export function databaseTestEnv(): Record<string, string> {
  const rootEnv = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../.env');
  const parsed: Record<string, string | undefined> = existsSync(rootEnv)
    ? parseEnv(readFileSync(rootEnv, 'utf8'))
    : {};
  const env: Record<string, string> = {};
  for (const name of ['DATABASE_URL', 'TEST_DATABASE_URL']) {
    const value = process.env[name] ?? parsed[name];
    if (value) env[name] = value;
  }
  return env;
}
