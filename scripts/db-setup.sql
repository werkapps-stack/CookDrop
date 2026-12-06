-- One-time setup per environment, run as a Postgres superuser (DECISIONS D2).
-- Creates the two roles (if missing) and a database owned by cookdrop_owner.
--
--   psql -v db=cookdrop -v owner_pw=... -v app_pw=... -f scripts/db-setup.sql postgres
--
-- cookdrop_owner: runs migrations (DATABASE_MIGRATE_URL).
-- cookdrop_app:   used by the running app (DATABASE_URL); rows only, no DDL.

\set ON_ERROR_STOP on

SELECT format('CREATE ROLE cookdrop_owner LOGIN PASSWORD %L', :'owner_pw')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cookdrop_owner') \gexec

SELECT format('CREATE ROLE cookdrop_app LOGIN PASSWORD %L', :'app_pw')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cookdrop_app') \gexec

SELECT format('CREATE DATABASE %I OWNER cookdrop_owner', :'db')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = :'db') \gexec

\connect :db

ALTER SCHEMA public OWNER TO cookdrop_owner;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT CONNECT ON DATABASE :"db" TO cookdrop_app;
GRANT USAGE ON SCHEMA public TO cookdrop_app;

-- Every table and sequence the owner creates later is usable (not alterable) by the app.
ALTER DEFAULT PRIVILEGES FOR ROLE cookdrop_owner IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO cookdrop_app;
ALTER DEFAULT PRIVILEGES FOR ROLE cookdrop_owner IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO cookdrop_app;
