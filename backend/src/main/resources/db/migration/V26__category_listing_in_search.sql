-- Category pages (price platform plan, step 5, PR 7) list a product under its type only when its label is checked, or
-- a local model's guess at least 70% sure (owner, 2026-12-12: "Checked + sure guesses"). The worker fills these columns
-- when it rebuilds this derived table, so the defaults hold only until the next rebuild.
ALTER TABLE prices.search_product ADD COLUMN type_sure boolean NOT NULL DEFAULT false;

-- The special variants the name holds (gluten-free, lactose-free and so on), which search and category pages put last.
ALTER TABLE prices.search_product ADD COLUMN variants text[] NOT NULL DEFAULT '{}';

-- Category order, computed per import (owner, 2026-12-12: "Build the full design"): within a type, names that say the
-- type first, special variants last, then most stores; an aisle takes turns between its types.
ALTER TABLE prices.search_product ADD COLUMN type_rank integer;
ALTER TABLE prices.search_product ADD COLUMN aisle_rank integer;

CREATE INDEX ix_search_product_type_rank ON prices.search_product (type_id, type_rank) WHERE type_sure;
CREATE INDEX ix_search_product_aisle_rank ON prices.search_product (aisle_id, aisle_rank) WHERE type_sure;

-- Every row reads the defaults until a rebuild, so the worker rebuilds on its next run even without a new archive.
UPDATE prices.search_state SET rebuilt_at = '-infinity';
