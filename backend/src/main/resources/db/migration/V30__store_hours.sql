-- Opening hours move from the web app's web.store_hours* tables into the price data, kept by the worker and served by
-- the backend (issue #869). Same shape and keys as before: chain code and store code, as the store directory uses them.
CREATE TABLE prices.store_hours (
    chain_code text NOT NULL,
    store_code text NOT NULL,
    -- Monday first; a null day is one the source did not describe.
    weekly jsonb NOT NULL,
    exceptions jsonb NOT NULL DEFAULT '[]',
    sundays text NOT NULL DEFAULT 'dated' CHECK (sundays IN ('dated', 'weekly')),
    source text NOT NULL CHECK (source IN ('chain', 'osm')),
    -- The store's own page, which the link check visits weekly.
    check_url text,
    verified_at timestamptz NOT NULL,
    link_status text CHECK (link_status IN ('ok', 'broken', 'unverified')),
    link_checked_at timestamptz,
    link_failures integer NOT NULL DEFAULT 0,
    PRIMARY KEY (chain_code, store_code)
);

-- Sunday and holiday hours a chain announces only days ahead; an empty store code covers the whole chain.
CREATE TABLE prices.store_hours_overlay (
    chain_code text NOT NULL,
    store_code text NOT NULL DEFAULT '',
    date date NOT NULL,
    ranges jsonb NOT NULL,
    source text NOT NULL CHECK (source IN ('chain', 'osm')),
    verified_at timestamptz NOT NULL,
    PRIMARY KEY (chain_code, store_code, date)
);

-- A run whose store count drops sharply is rejected, so a redesigned page cannot wipe a chain.
CREATE TABLE prices.store_hours_run (
    job text NOT NULL,
    chain_code text NOT NULL,
    accepted_count integer,
    accepted_at timestamptz,
    last_count integer,
    last_status text NOT NULL,
    last_error text,
    last_run_at timestamptz NOT NULL,
    PRIMARY KEY (job, chain_code)
);

-- One row per job, so the worker keeps each job's rest (weekly hours and the link check 7 days, the Sunday poll daily from
-- Thursday to Saturday).
CREATE TABLE prices.store_hours_job (
    job text PRIMARY KEY,
    started_at timestamptz NOT NULL,
    finished_at timestamptz,
    last_error text
);

-- Carries today's hours over, where the web app's tables exist; a new environment starts empty and fills on the first run.
DO $$
BEGIN
    IF to_regclass('web.store_hours') IS NOT NULL THEN
        INSERT INTO prices.store_hours
        SELECT chain_code, store_code, weekly, exceptions, sundays, source, check_url, verified_at, link_status,
               link_checked_at, link_failures
        FROM web.store_hours;
    END IF;

    IF to_regclass('web.store_hours_overlay') IS NOT NULL THEN
        INSERT INTO prices.store_hours_overlay
        SELECT chain_code, store_code, date, ranges, source, verified_at FROM web.store_hours_overlay;
    END IF;

    IF to_regclass('web.store_hours_run') IS NOT NULL THEN
        -- Without the accepted counts: they were matched against cijene.dev's store list, and the worker matches against
        -- prices.store, which lists fewer stores for some chains (KTC 54 there, 35 here), so the gate would reject them for good.
        INSERT INTO prices.store_hours_run
        SELECT job, chain_code, NULL, NULL, last_count, last_status, last_error, last_run_at
        FROM web.store_hours_run;
    END IF;

    IF to_regclass('web.store_location_sync') IS NOT NULL THEN
        INSERT INTO prices.store_hours_job
        SELECT replace(id, 'store-hours-', ''), started_at, finished_at, last_error
        FROM web.store_location_sync
        WHERE id LIKE 'store-hours-%' AND started_at IS NOT NULL;
    END IF;
END $$;
