-- Runs once, when the Postgres volume is created.
-- hotelia_test: isolated database for the integration tests (wiped by the tests).
-- langfuse: used only by the optional self-hosted Langfuse (profile "observability").
CREATE DATABASE hotelia_test OWNER hotelia;
CREATE DATABASE langfuse OWNER hotelia;
