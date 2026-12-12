-- Product search (price platform plan, step 5 D): one row per product that some store prices now, linked keys merged
-- under their main key. The worker rebuilds it after each import from the prices and catalogue schemas, so it is
-- derived data: the backup skips its rows with the rest of prices, and a restore gets it back with the first import.
CREATE TABLE prices.search_product (
    key text PRIMARY KEY,
    name text NOT NULL,
    brand text,
    type_id text,
    aisle_id text,
    chain_ids smallint[] NOT NULL,
    stores integer NOT NULL,
    min_cents integer NOT NULL,
    -- The display name lower case and without diacritics, for the exact-name tier.
    folded_name text NOT NULL,
    -- Every chain name, brand and the type's names, folded the same way, as simple lexemes.
    document tsvector NOT NULL
);

CREATE INDEX ix_search_product_document ON prices.search_product USING gin (document);
CREATE INDEX ix_search_product_folded_name ON prices.search_product (folded_name text_pattern_ops);

-- The catalogue's own words and how many products use each, for the query's typo fix.
CREATE TABLE prices.search_word (
    word text PRIMARY KEY,
    products integer NOT NULL
);
