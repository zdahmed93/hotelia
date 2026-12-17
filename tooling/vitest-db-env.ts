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
  // One id per `vitest` run (the main process): every test database of this run carries it, so
  // two runs at the same time (two terminals, two agents) never wipe each other's data.
  const env: Record<string, string> = { HOTELIA_TEST_RUN: String(process.pid) };
  for (const name of ['DATABASE_URL', 'TEST_DATABASE_URL']) {
    const value = process.env[name] ?? parsed[name];
    if (value) env[name] = value;
  }
  return env;
}

/**
 * Environment for the Qdrant integration tests: only QDRANT_URL, from the real environment
 * (CI service container) or the root .env.
 */
export function qdrantTestEnv(): Record<string, string> {
  const rootEnv = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../.env');
  const parsed: Record<string, string | undefined> = existsSync(rootEnv)
    ? parseEnv(readFileSync(rootEnv, 'utf8'))
    : {};
  const value = process.env.QDRANT_URL ?? parsed.QDRANT_URL;
  return { HOTELIA_TEST_RUN: String(process.pid), ...(value ? { QDRANT_URL: value } : {}) };
}

/**
 * Environment for the Kafka integration tests: DATABASE_URL (outbox) and KAFKA_BROKERS, from the
 * real environment (CI service containers) or the root .env.
 */
export function kafkaTestEnv(): Record<string, string> {
  const rootEnv = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../.env');
  const parsed: Record<string, string | undefined> = existsSync(rootEnv)
    ? parseEnv(readFileSync(rootEnv, 'utf8'))
    : {};
  const brokers = process.env.KAFKA_BROKERS ?? parsed.KAFKA_BROKERS ?? 'localhost:9092';
  return { ...databaseTestEnv(), KAFKA_BROKERS: brokers };
}
