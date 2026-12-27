-- One row per chain product and price with every store that charges it, a tenth of the size of current_price (#997).
CREATE TABLE prices.price_group (
    chain_product_id integer NOT NULL,
    price_cents integer NOT NULL CHECK (price_cents >= 0),
    special_cents integer NOT NULL DEFAULT 0 CHECK (special_cents >= 0),
    store_ids integer[] NOT NULL CHECK (cardinality(store_ids) > 0),
    PRIMARY KEY (chain_product_id, price_cents, special_cents)
) WITH (fillfactor = 85);

-- The archive version the groups match, and when all of them were last filled from scratch.
CREATE TABLE prices.price_group_state (
    id boolean PRIMARY KEY DEFAULT true CHECK (id),
    version text NOT NULL,
    filled_at timestamptz NOT NULL
);

-- What each import found when it compared the groups with current_price.
CREATE TABLE prices.price_group_check (
    checked_at timestamptz PRIMARY KEY,
    version text NOT NULL,
    slice smallint NOT NULL,
    products integer NOT NULL,
    differences integer NOT NULL
);
