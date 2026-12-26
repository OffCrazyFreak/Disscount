-- Store pins move from the web app's web.store_location into the price data, so the backend can serve them and filter by
-- distance (issue #867). The worker writes them; the backend only reads them.
ALTER TABLE prices.store
    ADD COLUMN lat double precision,
    ADD COLUMN lon double precision,
    ADD COLUMN pin_source text CHECK (pin_source IN ('upstream', 'chain_locator', 'dgu', 'geoapify', 'nominatim', 'manual')),
    ADD COLUMN pin_precision text CHECK (pin_precision IN ('building', 'street', 'settlement')),
    -- The address the pin was found for: when the chain's address changes, the pin is looked up again.
    ADD COLUMN pin_address text,
    ADD COLUMN pinned_at timestamptz,
    -- From cijene.dev's hand-kept store list, which the price archive lacks; the map's call button uses it.
    ADD COLUMN phone text,
    ADD CONSTRAINT ck_store_pin_whole CHECK ((lat IS NULL) = (lon IS NULL) AND (lat IS NULL) = (pin_source IS NULL));

-- When each source last failed for a store, so a store every source misses is retried a week later, not every day.
CREATE TABLE prices.store_pin_attempt (
    store_id integer PRIMARY KEY REFERENCES prices.store (id) ON DELETE CASCADE,
    attempts integer NOT NULL DEFAULT 0,
    last_attempt_at timestamptz,
    geoapify_missed_at timestamptz
);

-- One row per pin run, so the worker looks pins up once a day although it imports every 30 minutes.
CREATE TABLE prices.store_pin_run (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    started_at timestamptz NOT NULL,
    finished_at timestamptz,
    failure text
);
