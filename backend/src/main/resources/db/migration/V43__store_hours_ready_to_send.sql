-- Building this answer reads 3 MB of rows, so the worker does it once instead of every reader (docs/STORE-HOURS.md).
CREATE TABLE prices.store_hours_compact (
    -- One row, replaced whole.
    only_row boolean PRIMARY KEY DEFAULT true CHECK (only_row),
    -- Text, so it is sent exactly as written.
    body text NOT NULL,
    -- False until a weekly crawl has finished; such a set must not be cached.
    complete boolean NOT NULL,
    built_at timestamptz NOT NULL
);
