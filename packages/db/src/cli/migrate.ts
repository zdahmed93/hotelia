import { runMigrations } from '../client.js';
import { loadDbEnv } from '../config.js';
import { migrateServices } from '../services.js';

const env = loadDbEnv();

// Tables still in the public schema (apps/api) until identity takes them over (spec 001, T022).
await runMigrations(env.DATABASE_URL);
console.log('public: migrations applied');

// One schema and one role per service, each migrated with its own role (research R5).
for (const { service, applied } of await migrateServices(env.DATABASE_URL)) {
  console.log(`${service}: ${applied === null ? 'no migrations yet' : `${applied} applied`}`);
}
