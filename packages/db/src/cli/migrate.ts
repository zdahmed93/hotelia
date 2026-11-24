import { runMigrations } from '../client.js';
import { loadDbEnv } from '../config.js';

const env = loadDbEnv();
await runMigrations(env.DATABASE_URL);
console.log('Migrations applied.');
