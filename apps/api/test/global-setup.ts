import { dropRunDatabases } from '@hotelia/db/testing';
import { databaseTestEnv } from '../../../tooling/vitest-db-env.js';

/**
 * Runs in the Vitest main process, which does not get the test `env`: recompute it (same
 * process, so the same run id) and drop this run's databases once every test file is done.
 */
export default function setup(): () => Promise<void> {
  return () => dropRunDatabases(databaseTestEnv());
}
