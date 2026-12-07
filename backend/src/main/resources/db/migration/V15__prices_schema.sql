-- The prices schema: current prices that the price worker imports from cijene.dev's daily archives (docs/PRICE-WORKER.md).
-- The worker writes it and the backend only reads it (db/database-roles.sql). Products and stores get permanent integer
-- ids here, mapped from the keys the app already uses, so price rows stay small and offline store files stay stable.

CREATE SCHEMA IF NOT EXISTS prices;

CREATE TABLE prices.chain (
    id smallint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code text NOT NULL UNIQUE,
    first_seen date NOT NULL
);

CREATE TABLE prices.store (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    chain_id smallint NOT NULL REFERENCES prices.chain (id),
    code text NOT NULL,
    type text,
    address text,
    city text,
    zipcode text,
    first_seen date NOT NULL,
    CONSTRAINT uq_store_chain_code UNIQUE (chain_id, code)
);

-- The app's product key: the barcode without leading zeros, or "<chain>:<code>" for a product without one.
CREATE TABLE prices.product (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    key text NOT NULL UNIQUE CHECK (length(key) BETWEEN 1 AND 50)
);

-- A chain's own product code keeps the product key it was first seen with, as cijene.dev's own import does.
CREATE TABLE prices.chain_product (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    chain_id smallint NOT NULL REFERENCES prices.chain (id),
    code text NOT NULL,
    product_id integer NOT NULL REFERENCES prices.product (id),
    barcode text,
    name text,
    brand text,
    category text,
    unit text,
    quantity text,
    first_seen date NOT NULL,
    CONSTRAINT uq_chain_product_chain_code UNIQUE (chain_id, code)
);

CREATE INDEX ix_chain_product_product ON prices.chain_product (product_id);

-- One row per store and chain product. Fillfactor leaves room on each page so a daily price update stays heap-only.
-- No foreign keys: the worker takes both ids from the tables above, and a check per row made a first load of 13M rows
-- run for more than 8 minutes in a 512 MB Postgres (measured 2026-12-07).
CREATE TABLE prices.current_price (
    chain_product_id integer NOT NULL,
    store_id integer NOT NULL,
    price_cents integer NOT NULL CHECK (price_cents >= 0),
    special_cents integer CHECK (special_cents >= 0),
    available boolean,
    changed_on date NOT NULL,
    PRIMARY KEY (chain_product_id, store_id)
) WITH (fillfactor = 85);

-- No price columns here: an index holding them would stop the daily updates from staying heap-only.
CREATE INDEX ix_current_price_store ON prices.current_price (store_id);

-- Which data date each chain's prices are from; a chain missing from a day's archive keeps its older row.
CREATE TABLE prices.chain_day (
    chain_id smallint NOT NULL REFERENCES prices.chain (id),
    data_date date NOT NULL,
    archive_updated timestamptz NOT NULL,
    price_rows integer NOT NULL,
    stores integer NOT NULL,
    PRIMARY KEY (chain_id, data_date)
);

-- The ledger: one row per imported version of a day's archive, with what each chain file held.
CREATE TABLE prices.archive_version (
    data_date date NOT NULL,
    updated timestamptz NOT NULL,
    size bigint NOT NULL,
    etag text,
    imported_at timestamptz NOT NULL,
    chains jsonb NOT NULL,
    PRIMARY KEY (data_date, updated)
);

CREATE TABLE prices.import_run (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    started_at timestamptz NOT NULL,
    finished_at timestamptz NOT NULL,
    versions jsonb NOT NULL,
    failures jsonb NOT NULL
);

-- Per-store price changes for alerts and the chain-average history, kept 90 days in monthly partitions; older
-- history lives in R2 only. A null new price means the product left the store's list.
CREATE TABLE prices.price_change (
    data_date date NOT NULL,
    chain_product_id integer NOT NULL,
    store_id integer NOT NULL,
    old_price_cents integer,
    new_price_cents integer,
    old_special_cents integer,
    new_special_cents integer,
    PRIMARY KEY (data_date, chain_product_id, store_id)
) PARTITION BY RANGE (data_date);

-- Runs as its owner, the migrator, because only a table's owner may add or drop its partitions; the worker may call it.
CREATE FUNCTION prices.keep_price_change_partitions(today date) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS
$$
DECLARE
    month date;
    partition record;
BEGIN
    FOR month IN SELECT generate_series(date_trunc('month', today), date_trunc('month', today) + interval '1 month', interval '1 month')::date
    LOOP
        EXECUTE format('CREATE TABLE IF NOT EXISTS prices.%I PARTITION OF prices.price_change FOR VALUES FROM (%L) TO (%L)',
                       'price_change_' || to_char(month, 'YYYY_MM'), month, (month + interval '1 month')::date);
    END LOOP;

    -- A month goes once its last day is more than 90 days old.
    FOR partition IN
        SELECT c.relname FROM pg_inherits i
        JOIN pg_class c ON c.oid = i.inhrelid
        WHERE i.inhparent = 'prices.price_change'::regclass
          AND c.relname ~ '^price_change_\d{4}_\d{2}$'
          AND (to_date(substr(c.relname, 14), 'YYYY_MM') + interval '1 month')::date <= today - 90
    LOOP
        EXECUTE format('DROP TABLE prices.%I', partition.relname);
    END LOOP;
END
$$;

-- Only the worker may call it (db/database-roles.sql): any other caller could drop the change log's months.
REVOKE ALL ON FUNCTION prices.keep_price_change_partitions(date) FROM PUBLIC;
