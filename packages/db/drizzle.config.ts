import { defineConfig } from 'drizzle-kit';

// `db:generate` only diffs the schema against the migrations folder: no database needed.
// `db:studio` loads DATABASE_URL from the root .env (see package.json scripts).
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/schema.ts',
  out: './drizzle',
  dbCredentials: { url: process.env.DATABASE_URL ?? 'postgresql://localhost:5432/hotelia' },
  strict: true,
  verbose: true,
});
