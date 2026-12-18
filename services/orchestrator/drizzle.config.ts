import { defineConfig } from 'drizzle-kit';

// `db:generate` diffs src/db/schema.ts against ./drizzle: no database needed. The migrations are
// applied by `pnpm db:migrate` (packages/db) with the service's own role, which owns the schema.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
  schemaFilter: ['orchestrator'],
  migrations: { schema: 'orchestrator', table: '__drizzle_migrations' },
  strict: true,
  verbose: true,
});
