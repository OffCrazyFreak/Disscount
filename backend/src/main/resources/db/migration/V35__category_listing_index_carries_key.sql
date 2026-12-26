-- Pages order by rank then key, so the key in the index spares a deep page its row reads (444 to 1.3 ms on dev).
DROP INDEX prices.ix_search_product_type_rank;
CREATE INDEX ix_search_product_type_rank ON prices.search_product (type_id, type_rank, key) WHERE type_sure;

DROP INDEX prices.ix_search_product_aisle_rank;
CREATE INDEX ix_search_product_aisle_rank ON prices.search_product (aisle_id, aisle_rank, key) WHERE type_sure;
