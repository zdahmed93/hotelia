import { createDatabase } from '../client.js';
import { loadDbEnv } from '../config.js';
import { DEMO_ACCOUNTS, seedDemoData } from '../seed.js';

const env = loadDbEnv();
const database = createDatabase(env.DATABASE_URL, { max: 1 });
try {
  await seedDemoData(database.db, { password: env.DEMO_PASSWORD });
  console.log('Demo accounts (password: DEMO_PASSWORD from .env):');
  for (const account of DEMO_ACCOUNTS) {
    console.log(`  ${account.role.padEnd(6)} ${account.email}`);
  }
} finally {
  await database.close();
}
