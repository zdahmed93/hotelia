-- One schema and one login role per service (constitution, principle III; spec 001, research R5).
-- Each role owns its own schema only: a service can neither read nor write another service's
-- tables. Idempotent: also run by `pnpm db:migrate` on every database it migrates (hotelia,
-- hotelia_test, CI), since this init script only runs when the Docker volume is created.
-- Local development passwords only (svc_<name> / svc_<name>); online, roles and passwords come
-- from Secrets Manager (spec 004).

DO $$
DECLARE
  svc text;
BEGIN
  FOREACH svc IN ARRAY ARRAY[
    'identity', 'knowledge', 'llm_gateway', 'guests', 'operations',
    'insights', 'distribution', 'approvals', 'orchestrator'
  ]
  LOOP
    -- Roles are global to the server: two databases set up at the same time (parallel test runs)
    -- may race to create the same role.
    BEGIN
      EXECUTE format('CREATE ROLE %I LOGIN PASSWORD %L', 'svc_' || svc, 'svc_' || svc);
    EXCEPTION WHEN duplicate_object OR unique_violation THEN
      NULL;
    END;
    EXECUTE format('CREATE SCHEMA IF NOT EXISTS %I AUTHORIZATION %I', svc, 'svc_' || svc);
    EXECUTE format('ALTER SCHEMA %I OWNER TO %I', svc, 'svc_' || svc);
    -- No access to the public schema, nor to any other service schema.
    EXECUTE format('REVOKE ALL ON SCHEMA public FROM %I', 'svc_' || svc);
    -- Drizzle keeps its migration journal in this schema: one journal per service.
    EXECUTE format('ALTER ROLE %I SET search_path = %I', 'svc_' || svc, svc);
  END LOOP;
END
$$;

REVOKE CREATE ON SCHEMA public FROM PUBLIC;
