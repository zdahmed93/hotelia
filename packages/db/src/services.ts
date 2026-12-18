import { readMigrationFiles } from 'drizzle-orm/migrator';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';

/**
 * Migrations of the services (constitution III; spec 001, research R5): one Postgres schema per
 * service, owned by the service's own role (`svc_<schema>`), which can touch no other schema.
 * Each service generates its migrations into `services/<name>/drizzle/` (`pnpm db:generate`);
 * `pnpm db:migrate` creates the schemas and roles, then applies them, each with its own role.
 */
export interface ServiceTarget {
  /** Folder under services/ and service name, e.g. llm-gateway. */
  service: string;
  /** Postgres schema, e.g. llm_gateway; its role is svc_<schema>. */
  schema: string;
  migrationsFolder: string;
}

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

const SERVICES_WITH_DATABASE = [
  'identity',
  'llm-gateway',
  'knowledge',
  'guests',
  'operations',
  'insights',
  'distribution',
  'approvals',
  'orchestrator',
] as const;

export const SERVICE_TARGETS: readonly ServiceTarget[] = SERVICES_WITH_DATABASE.map((service) => ({
  service,
  schema: service.replace(/-/g, '_'),
  migrationsFolder: path.join(REPO_ROOT, 'services', service, 'drizzle'),
}));

/** Creates the schemas and roles (idempotent); the same script as docker/postgres/init. */
const SCHEMAS_SQL = path.join(REPO_ROOT, 'docker/postgres/init/10-service-schemas.sql');

/**
 * URL of a service on the database of `baseUrl`: only the credentials come from
 * `<PREFIX>_DATABASE_URL` (local default: svc_<schema> / svc_<schema>), so migrating hotelia_test
 * never touches hotelia.
 */
export function serviceDatabaseUrl(
  baseUrl: string,
  target: ServiceTarget,
  env: Readonly<Record<string, string | undefined>> = process.env,
): string {
  const url = new URL(baseUrl);
  const own = env[`${target.schema.toUpperCase()}_DATABASE_URL`]?.trim();
  const role = `svc_${target.schema}`;
  if (own) {
    const credentials = new URL(own);
    url.username = credentials.username;
    url.password = credentials.password;
  } else {
    url.username = role;
    url.password = role;
  }
  return url.toString();
}

/** Runs the schema and role script on the database of `adminUrl` (a role allowed CREATE ROLE). */
export async function applyServiceSchemas(adminUrl: string): Promise<void> {
  const sql = postgres(adminUrl, { max: 1, onnotice: () => undefined });
  try {
    await sql.unsafe(readFileSync(SCHEMAS_SQL, 'utf8'));
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/**
 * Applies the migrations of one service, connected as its own role: the tables belong to that
 * role, and the journal (`<schema>.__drizzle_migrations`, Drizzle's format) lives in its schema.
 * Same algorithm as Drizzle's migrator, without its `CREATE SCHEMA` (the role may not create
 * schemas). Returns the number of migrations applied.
 */
export async function migrateServiceSchema(url: string, target: ServiceTarget): Promise<number> {
  const { schema } = target;
  if (!/^[a-z][a-z_]*$/.test(schema)) throw new Error(`Invalid schema name: ${schema}`);
  const migrations = readMigrationFiles({ migrationsFolder: target.migrationsFolder });
  const sql = postgres(url, {
    max: 1,
    onnotice: () => undefined,
    connection: { search_path: schema },
  });
  // The schema names come from the fixed list above: safe to quote as identifiers.
  const journal = `"${schema}"."__drizzle_migrations"`;
  try {
    const [owner] = await sql<{ owner: string; me: string }[]>`
      select pg_get_userbyid(nspowner) as owner, current_user as me
      from pg_namespace where nspname = ${schema}`;
    if (!owner) {
      throw new Error(
        `Schema ${schema} is missing: run docker/postgres/init/10-service-schemas.sql`,
      );
    }
    if (owner.owner !== owner.me) {
      throw new Error(
        `Migrations of ${schema} must run as svc_${schema}, its owner (connected as ${owner.me})`,
      );
    }
    return await sql.begin(async (tx) => {
      // Two migrate runs at the same time apply each migration once.
      await tx`select pg_advisory_xact_lock(hashtext(${`migrate:${schema}`}))`;
      await tx.unsafe(
        `create table if not exists ${journal} (id serial primary key, hash text not null, created_at bigint)`,
      );
      const [last] = await tx.unsafe<{ created_at: string }[]>(
        `select created_at from ${journal} order by created_at desc limit 1`,
      );
      let applied = 0;
      for (const migration of migrations) {
        if (last && Number(last.created_at) >= migration.folderMillis) continue;
        for (const statement of migration.sql) {
          if (statement.trim()) await tx.unsafe(statement);
        }
        await tx.unsafe(`insert into ${journal} (hash, created_at) values ($1, $2)`, [
          migration.hash,
          migration.folderMillis,
        ]);
        applied += 1;
      }
      return applied;
    });
  } finally {
    await sql.end({ timeout: 5 });
  }
}

export interface ServiceMigrationResult {
  service: string;
  /** Number of migrations applied; null when the service has none yet. */
  applied: number | null;
}

/** Creates the schemas and roles, then migrates every service that has migrations. */
export async function migrateServices(
  adminUrl: string,
  env: Readonly<Record<string, string | undefined>> = process.env,
): Promise<ServiceMigrationResult[]> {
  await applyServiceSchemas(adminUrl);
  const results: ServiceMigrationResult[] = [];
  for (const target of SERVICE_TARGETS) {
    if (!existsSync(path.join(target.migrationsFolder, 'meta/_journal.json'))) {
      results.push({ service: target.service, applied: null });
      continue;
    }
    const applied = await migrateServiceSchema(serviceDatabaseUrl(adminUrl, target, env), target);
    results.push({ service: target.service, applied });
  }
  return results;
}
