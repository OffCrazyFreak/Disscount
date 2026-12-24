-- Every store's opening hours in the small form the web app reads (docs/STORE-HOURS.md, The compact payload), written by
-- the worker on every run. Building it from 3 MB of rows for each reader is work only the worker needs to do once.
CREATE TABLE prices.store_hours_compact (
    -- One row, replaced whole.
    only_row boolean PRIMARY KEY DEFAULT true CHECK (only_row),
    -- Text, so it is sent exactly as written.
    body text NOT NULL,
    -- False until a weekly crawl has finished; such a set must not be cached.
    complete boolean NOT NULL,
    built_at timestamptz NOT NULL
);
