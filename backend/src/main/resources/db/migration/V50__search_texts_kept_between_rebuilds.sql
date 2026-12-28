-- Empty until the next rebuild, which prepares every text once and then only the changed ones (docs/SEARCH.md).
ALTER TABLE prices.search_product ADD COLUMN text_hash uuid;
