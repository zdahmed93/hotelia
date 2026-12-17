-- Runs once, when the Postgres volume is created.
-- hotelia_test: isolated database for the integration tests (wiped by the tests).
CREATE DATABASE hotelia_test OWNER hotelia;
