-- The four database logins and what each may touch (#429 R11, docs/INFRASTRUCTURE.md, Database roles).
--
--   migrator  owns the app, auth, web, drizzle, prices and catalogue schemas and every table in them; Flyway and drizzle run as it
--   backend   the Spring runtime: reads and writes app, reads prices and catalogue, reads the few better-auth columns it shows or
--             cleans, runs the two audit purge functions
--   web       the Next.js runtime: reads and writes auth and web, reads app.erasure_ledger's user ids
--   worker    the price worker: reads and writes prices and catalogue, keeps its change partitions, reads the product
--             and deletion columns of shopping lists to count them, reads who watches what at which chains and writes the
--             notifications from it, reaches nothing else: no person's name, no email address
--   Neither runtime login may update, delete or truncate app.admin_audit or web.security_event.
--
-- Run it as the database owner (POSTGRES_USER) with psql 15 or newer. It is idempotent: it creates what is missing,
-- hands every table to the migrator and replaces the runtime logins' grants with exactly the ones below, so a second
-- run changes nothing. Run it again after a migration that ran under another login, and after a restore.
--
--   read -rs MIGRATOR_PASSWORD; read -rs BACKEND_PASSWORD; read -rs WEB_PASSWORD; read -rs WORKER_PASSWORD
--   export MIGRATOR_PASSWORD BACKEND_PASSWORD WEB_PASSWORD WORKER_PASSWORD
--   psql -d "$POSTGRES_DB" -f db/database-roles.sql
--
-- A password variable left unset or empty keeps that login's current password, so a re-run needs none of them.
-- psql variables migrator, backend, web and worker (-v backend=...) override the login names below.

\set ON_ERROR_STOP on
\set QUIET on

\if :{?migrator}
\else
  \set migrator disscount_migrator
\endif

\if :{?backend}
\else
  \set backend disscount_backend
\endif

\if :{?web}
\else
  \set web disscount_web
\endif

\if :{?worker}
\else
  \set worker disscount_worker
\endif

\getenv migrator_password MIGRATOR_PASSWORD
\getenv backend_password BACKEND_PASSWORD
\getenv web_password WEB_PASSWORD
\getenv worker_password WORKER_PASSWORD

BEGIN;

-- Before the deploy that moves the tables, grants per schema would miss every table, and nothing would say so.
DO $$
BEGIN
    IF to_regclass('public.app_user') IS NOT NULL OR to_regclass('public."user"') IS NOT NULL THEN
        RAISE EXCEPTION 'the tables are still in public: deploy the release that moves them into app and auth first';
    END IF;
END
$$;


-- Logins. A new one has no password and so cannot sign in until it gets one.

SELECT format('CREATE ROLE %I LOGIN', name)
FROM unnest(array[:'migrator', :'backend', :'web', :'worker']) AS name
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = name)
\gexec

-- The runtime logins can never own, create or bypass anything. The migrator gets the same unless it is the owner.
SELECT format('ALTER ROLE %I NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS LOGIN', name)
FROM unnest(array[:'migrator', :'backend', :'web', :'worker']) AS name
WHERE name <> current_user
\gexec

-- An error report quotes its statement, so it must never show one that holds a password.
\set VERBOSITY terse
\set SHOW_CONTEXT never

\if :{?migrator_password}
  SELECT format('ALTER ROLE %I PASSWORD %L', :'migrator', :'migrator_password') WHERE :'migrator_password' <> ''
  \gexec
\endif

\if :{?backend_password}
  SELECT format('ALTER ROLE %I PASSWORD %L', :'backend', :'backend_password') WHERE :'backend_password' <> ''
  \gexec
\endif

\if :{?web_password}
  SELECT format('ALTER ROLE %I PASSWORD %L', :'web', :'web_password') WHERE :'web_password' <> ''
  \gexec
\endif

\if :{?worker_password}
  SELECT format('ALTER ROLE %I PASSWORD %L', :'worker', :'worker_password') WHERE :'worker_password' <> ''
  \gexec
\endif

\set VERBOSITY default
\set SHOW_CONTEXT errors

-- Older images name tables without a schema, so these paths keep a Rollback past R11 working (docs/INFRASTRUCTURE.md).
-- The migrator keeps the default path: Flyway finds its history table in the first schema of it.
ALTER ROLE :"backend" SET search_path = app, auth, public;
ALTER ROLE :"web" SET search_path = auth, web, app, public;
ALTER ROLE :"worker" SET search_path = prices;


-- The database and its schemas.

SELECT format('GRANT CONNECT ON DATABASE %I TO %I, %I, %I, %I', current_database(), :'migrator', :'backend', :'web', :'worker')
\gexec

-- New schemas are made by the migrations, so the migrator may create them; public keeps Flyway's history table.
SELECT format('GRANT CREATE ON DATABASE %I TO %I', current_database(), :'migrator')
\gexec

GRANT USAGE, CREATE ON SCHEMA public TO :"migrator";

CREATE SCHEMA IF NOT EXISTS app AUTHORIZATION :"migrator";
CREATE SCHEMA IF NOT EXISTS auth AUTHORIZATION :"migrator";
CREATE SCHEMA IF NOT EXISTS web AUTHORIZATION :"migrator";
CREATE SCHEMA IF NOT EXISTS drizzle AUTHORIZATION :"migrator";
CREATE SCHEMA IF NOT EXISTS prices AUTHORIZATION :"migrator";
CREATE SCHEMA IF NOT EXISTS catalogue AUTHORIZATION :"migrator";

ALTER SCHEMA app OWNER TO :"migrator";
ALTER SCHEMA auth OWNER TO :"migrator";
ALTER SCHEMA web OWNER TO :"migrator";
ALTER SCHEMA drizzle OWNER TO :"migrator";
ALTER SCHEMA prices OWNER TO :"migrator";
ALTER SCHEMA catalogue OWNER TO :"migrator";

-- Tables made before the migrator existed, or by a migration run as another login, belong to it from now on,
-- because only a table's owner may alter it. A table's own sequences follow it.
SELECT format('ALTER %s %I.%I OWNER TO %I',
              CASE c.relkind WHEN 'S' THEN 'SEQUENCE' WHEN 'v' THEN 'VIEW' ELSE 'TABLE' END,
              n.nspname, c.relname, :'migrator')
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE (n.nspname IN ('app', 'auth', 'web', 'drizzle', 'prices', 'catalogue') OR (n.nspname = 'public' AND c.relname = 'flyway_schema_history'))
  AND c.relkind IN ('r', 'p', 'v', 'S')
  AND pg_get_userbyid(c.relowner) <> :'migrator'
  AND NOT EXISTS (SELECT FROM pg_depend d WHERE d.objid = c.oid AND d.deptype IN ('a', 'i'))
\gexec

-- A SECURITY DEFINER function runs as its owner, so the purge functions run as the migrator, never as the owner login.
SELECT format('ALTER FUNCTION %s OWNER TO %I', p.oid::regprocedure, :'migrator')
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname IN ('app', 'auth', 'web', 'prices', 'catalogue')
  AND pg_get_userbyid(p.proowner) <> :'migrator'
  AND NOT EXISTS (SELECT FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e')
\gexec


-- Start the runtime logins from nothing, so a grant removed from this file is removed from the database too.

REVOKE ALL ON SCHEMA app, auth, web, drizzle, prices, catalogue, public FROM :"backend", :"web", :"worker";
REVOKE ALL ON ALL TABLES IN SCHEMA app, auth, web, drizzle, prices, catalogue, public FROM :"backend", :"web", :"worker";
REVOKE ALL ON ALL SEQUENCES IN SCHEMA app, auth, web, drizzle, prices, catalogue, public FROM :"backend", :"web", :"worker";
ALTER DEFAULT PRIVILEGES FOR ROLE :"migrator" REVOKE ALL ON TABLES FROM :"backend", :"web", :"worker";
ALTER DEFAULT PRIVILEGES FOR ROLE :"migrator" REVOKE ALL ON SEQUENCES FROM :"backend", :"web", :"worker";
ALTER DEFAULT PRIVILEGES FOR ROLE :"migrator" IN SCHEMA app, auth, web, prices, catalogue REVOKE ALL ON TABLES FROM :"backend", :"web", :"worker";
ALTER DEFAULT PRIVILEGES FOR ROLE :"migrator" IN SCHEMA app, auth, web, prices, catalogue REVOKE ALL ON SEQUENCES FROM :"backend", :"web", :"worker";
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app, auth, web, prices, catalogue FROM :"backend", :"web", :"worker";

-- Postgres lets everyone run a new function; here only the logins granted below may run one.
ALTER DEFAULT PRIVILEGES FOR ROLE :"migrator" REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;


-- backend: the app schema. Tables the migrator makes later get the same, so a new migration needs no grant.

GRANT USAGE ON SCHEMA app TO :"backend";
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA app TO :"backend";
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA app TO :"backend";
ALTER DEFAULT PRIVILEGES FOR ROLE :"migrator" IN SCHEMA app GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO :"backend";
ALTER DEFAULT PRIVILEGES FOR ROLE :"migrator" IN SCHEMA app GRANT USAGE, SELECT ON SEQUENCES TO :"backend";

-- backend reads only what AuthIdentityDao uses: the admin user list (email, last sign-in) and the session
-- retention job (deletes expired sessions, clears old addresses), and which sessions still run, by id, to forget
-- the push devices of the others. No password hash, key or other login data,
-- and no delete of a login: Next.js deletes logins, and the erasure replay runs as the migrator (docs/AUTH.md, 7.4).
GRANT USAGE ON SCHEMA auth TO :"backend";

SELECT format('GRANT SELECT (id, email, last_login_at) ON auth."user" TO %I', :'backend')
WHERE to_regclass('auth."user"') IS NOT NULL
\gexec

SELECT format('GRANT SELECT (id, user_id, created_at, updated_at, expires_at, ip_address), UPDATE (ip_address), DELETE '
              'ON auth.session TO %I', :'backend')
WHERE to_regclass('auth.session') IS NOT NULL
\gexec

-- When a password last changed, never the password: a new one also ends push on devices whose session had expired.
SELECT format('GRANT SELECT (user_id, provider_id, updated_at) ON auth.account TO %I', :'backend')
WHERE to_regclass('auth.account') IS NOT NULL
\gexec


-- web: the auth and web schemas, now and later.

GRANT USAGE ON SCHEMA auth, web TO :"web";
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA auth, web TO :"web";
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA auth, web TO :"web";
ALTER DEFAULT PRIVILEGES FOR ROLE :"migrator" IN SCHEMA auth, web GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO :"web";
ALTER DEFAULT PRIVILEGES FOR ROLE :"migrator" IN SCHEMA auth, web GRANT USAGE, SELECT ON SEQUENCES TO :"web";

-- The login delete and the sensitive action guard only ask whether an id has an erasure tombstone.
GRANT USAGE ON SCHEMA app TO :"web";

SELECT format('GRANT SELECT (user_id) ON app.erasure_ledger TO %I', :'web')
WHERE to_regclass('app.erasure_ledger') IS NOT NULL
\gexec



-- The audit tables are append only: the runtime logins insert and read, and rows leave only through the purge
-- functions below, which delete nothing younger than the privacy policy promises (docs/ADMIN.md, section 8).
-- A new append-only table joins this list, so the grants above cannot hand it UPDATE or DELETE.

SELECT format('REVOKE UPDATE, DELETE, TRUNCATE ON %s FROM %I, %I', append_only, :'backend', :'web')
FROM unnest(array['app.admin_audit', 'web.security_event']) AS append_only
WHERE to_regclass(append_only) IS NOT NULL
\gexec

-- A choice stays as it was made; only deleting the account removes it, so DELETE is left (docs/PUSH.md).
SELECT format('REVOKE UPDATE, TRUNCATE ON app.notification_choice FROM %I', :'backend')
WHERE to_regclass('app.notification_choice') IS NOT NULL
\gexec

-- prices: the worker writes it, the backend only reads it (docs/PRICE-WORKER.md). The partition function is the
-- worker's only way to add or drop a month of price changes, since only the migrator owns the table.
GRANT USAGE ON SCHEMA prices TO :"worker", :"backend";
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA prices TO :"worker";
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA prices TO :"worker";
GRANT SELECT ON ALL TABLES IN SCHEMA prices TO :"backend";
ALTER DEFAULT PRIVILEGES FOR ROLE :"migrator" IN SCHEMA prices GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO :"worker";
ALTER DEFAULT PRIVILEGES FOR ROLE :"migrator" IN SCHEMA prices GRANT USAGE, SELECT ON SEQUENCES TO :"worker";
ALTER DEFAULT PRIVILEGES FOR ROLE :"migrator" IN SCHEMA prices GRANT SELECT ON TABLES TO :"backend";

SELECT format('GRANT EXECUTE ON FUNCTION %s TO %I', 'prices.keep_price_change_partitions(date)', :'worker')
WHERE to_regprocedure('prices.keep_price_change_partitions(date)') IS NOT NULL
\gexec

-- catalogue: product links, which nothing can rebuild, so the backup keeps them (docs/PRICE-WORKER.md).
-- Same split as prices: the worker writes, the backend reads. Run before the release that creates the schema's
-- tables, so they get these grants as Flyway makes them.
GRANT USAGE ON SCHEMA catalogue TO :"worker", :"backend";
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA catalogue TO :"worker";
SELECT format('REVOKE INSERT, UPDATE, DELETE ON catalogue.product_name_approval, catalogue.approved_name_row FROM %I', :'worker')
WHERE to_regclass('catalogue.product_name_approval') IS NOT NULL
\gexec
SELECT format('REVOKE UPDATE, DELETE ON catalogue.product_name_candidate, catalogue.product_name_batch FROM %I', :'worker')
WHERE to_regclass('catalogue.product_name_approval') IS NOT NULL
\gexec
SELECT format('GRANT UPDATE(active, changed_at) ON catalogue.product_name_batch TO %I', :'worker')
WHERE to_regclass('catalogue.product_name_approval') IS NOT NULL
\gexec
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA catalogue TO :"worker";
GRANT SELECT ON ALL TABLES IN SCHEMA catalogue TO :"backend";
ALTER DEFAULT PRIVILEGES FOR ROLE :"migrator" IN SCHEMA catalogue GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO :"worker";
ALTER DEFAULT PRIVILEGES FOR ROLE :"migrator" IN SCHEMA catalogue GRANT USAGE, SELECT ON SEQUENCES TO :"worker";
ALTER DEFAULT PRIVILEGES FOR ROLE :"migrator" IN SCHEMA catalogue GRANT SELECT ON TABLES TO :"backend";

-- The worker counts how many lists and watchlists hold a product to order the unsure-type export (owner, 2026-12-13):
-- product and deletion columns only, never a list's name or who shares it.
GRANT USAGE ON SCHEMA app TO :"worker";

SELECT format('GRANT SELECT (shopping_list_id, ean, deleted_at) ON app.shopping_list_item TO %I', :'worker')
WHERE to_regclass('app.shopping_list_item') IS NOT NULL
\gexec

SELECT format('GRANT SELECT (id, deleted_at) ON app.shopping_list TO %I', :'worker')
WHERE to_regclass('app.shopping_list') IS NOT NULL
\gexec

-- It finds price drops from the watches and pinned chains of live accounts, known only by their id (owner, 2026-12-23),
-- and reads every notification to send it, a saved card's name included (owner, 2026-12-24).
SELECT format('GRANT SELECT (user_id, product_api_id, watch_type, threshold_value, deleted_at) ON app.watchlist_item TO %I',
              :'worker')
WHERE to_regclass('app.watchlist_item') IS NOT NULL
\gexec

SELECT format('GRANT SELECT (user_id, store_name) ON app.pinned_store TO %I', :'worker')
WHERE to_regclass('app.pinned_store') IS NOT NULL
\gexec

SELECT format('GRANT SELECT (id, deleted_at) ON app.app_user TO %I', :'worker')
WHERE to_regclass('app.app_user') IS NOT NULL
\gexec

SELECT format('GRANT SELECT, INSERT, UPDATE, DELETE ON %s TO %I', written, :'worker')
FROM unnest(array['app.watch_state', 'app.notification', 'app.alert_run']) AS written
WHERE to_regclass(written) IS NOT NULL
\gexec

-- It sends the push notifications (docs/PUSH.md): it reads the devices and hours, counts failures, removes dead
-- devices and claims a person's day.
SELECT format('GRANT SELECT (id, user_id, endpoint, p256dh, auth, locale, failures, failing_since), '
              'UPDATE (last_success_at, failures, failing_since), DELETE ON app.push_subscription TO %I', :'worker')
WHERE to_regclass('app.push_subscription') IS NOT NULL
\gexec

SELECT format('GRANT SELECT ON app.alert_settings TO %I', :'worker')
WHERE to_regclass('app.alert_settings') IS NOT NULL
\gexec

SELECT format('GRANT SELECT, INSERT, UPDATE, DELETE ON app.push_message TO %I', :'worker')
WHERE to_regclass('app.push_message') IS NOT NULL
\gexec

-- It also claims a person's week before the web app sends the weekly email (docs/EMAIL.md); it never reads an address.
SELECT format('GRANT SELECT, INSERT, DELETE ON app.email_message TO %I', :'worker')
WHERE to_regclass('app.email_message') IS NOT NULL
\gexec

-- The audit retention job runs in Spring, so only the backend login may run the purges; it reaches no web table.
GRANT USAGE ON SCHEMA web TO :"backend";

SELECT format('GRANT EXECUTE ON FUNCTION %s TO %I', purge, :'backend')
FROM unnest(array['app.purge_admin_audit()', 'web.purge_security_events()']) AS purge
WHERE to_regprocedure(purge) IS NOT NULL
\gexec

COMMIT;

\echo database roles: :migrator, :backend, :web and :worker are set up
