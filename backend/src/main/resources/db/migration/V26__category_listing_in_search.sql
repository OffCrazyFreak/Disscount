-- Category pages (price platform plan, step 5, PR 7) list a product under its type only when its label is checked, or
-- a local model's guess at least 70% sure (owner, 2026-12-12: "Checked + sure guesses"). The worker sets the flag when
-- it rebuilds this derived table, so the default only holds until the next rebuild.
ALTER TABLE prices.search_product ADD COLUMN type_sure boolean NOT NULL DEFAULT false;

CREATE INDEX ix_search_product_sure_aisle ON prices.search_product (aisle_id) WHERE type_sure;
CREATE INDEX ix_search_product_sure_type ON prices.search_product (type_id) WHERE type_sure;

-- Every row reads false until a rebuild, so the worker rebuilds on its next run even without a new archive, as after V23.
UPDATE prices.search_state SET rebuilt_at = '-infinity';
