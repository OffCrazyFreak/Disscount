-- A category page orders by rank then key, so with the key in the index a deep page reads no table rows: page 100 of
-- an aisle spent 324 of 438 ms fetching rows on dev (2026-12-22, after Sentry DISSCOUNT-BACKEND-M).
DROP INDEX prices.ix_search_product_type_rank;
CREATE INDEX ix_search_product_type_rank ON prices.search_product (type_id, type_rank, key) WHERE type_sure;

DROP INDEX prices.ix_search_product_aisle_rank;
CREATE INDEX ix_search_product_aisle_rank ON prices.search_product (aisle_id, aisle_rank, key) WHERE type_sure;
