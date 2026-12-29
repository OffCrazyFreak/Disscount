-- Each chain product's price over its stores, the way /v1/products/{key} averages current prices (the lower of the
-- regular and special price per store, unavailable stores left out), with a row only on the days it changes. A row
-- with no price and 0 stores means the chain stopped selling it. The worker writes it (docs/PRICE-WORKER.md), kept for
-- good: a few million rows over years (price platform plan, step 4). No foreign key, as in current_price.
CREATE TABLE prices.chain_price_history (
    chain_product_id integer NOT NULL,
    data_date date NOT NULL,
    avg_cents integer,
    min_cents integer,
    max_cents integer,
    stores integer NOT NULL,
    PRIMARY KEY (chain_product_id, data_date),
    CONSTRAINT ck_chain_price_history_gone CHECK ((avg_cents IS NULL) = (stores = 0))
);

-- A file with under half of the chain's previous rows or under 60% of its stores, where charts break the line.
ALTER TABLE prices.chain_day ADD COLUMN partial boolean NOT NULL DEFAULT false;
