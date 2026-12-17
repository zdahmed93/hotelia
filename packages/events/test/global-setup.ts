import { dropRunDatabases } from '@hotelia/db/testing';
import { kafkaTestEnv } from '../../../tooling/vitest-db-env.js';

/** Drops this run's test databases once every test file is done (same run id as the tests). */
export default function setup(): () => Promise<void> {
  return () => dropRunDatabases(kafkaTestEnv());
}
