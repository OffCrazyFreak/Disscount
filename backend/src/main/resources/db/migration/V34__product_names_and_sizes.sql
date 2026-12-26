-- Each chain product's cleaned name and pack size, filled by the worker's parser (issue #871); NULL until it runs.
ALTER TABLE prices.chain_product
    ADD COLUMN display_name text,
    ADD COLUMN size_amount numeric(14, 6),
    ADD COLUMN size_unit text CHECK (size_unit IN ('kg', 'l', 'kom', 'm')),
    ADD COLUMN size_source text CHECK (size_source IN ('name', 'quantity', 'unit_price', 'none')),
    -- Price over the chain's own unit price, the median of its stores; the parser's check and fallback.
    ADD COLUMN unit_price_size numeric(14, 6),
    -- The parser version that last sized the row; a new version or a changed unit_price_size sizes it again.
    ADD COLUMN sized_version smallint;

ALTER TABLE prices.search_product
    ADD COLUMN size_amount numeric(14, 6),
    ADD COLUMN size_unit text,
    -- The lowest shown price per kg, l, m or piece, in cents, for the unit price sort.
    ADD COLUMN min_unit_cents integer;
