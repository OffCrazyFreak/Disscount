-- What a product's search text and variants were made from, so the worker's rebuild prepares only the changed ones again
-- (docs/SEARCH.md). Empty until the next rebuild, which prepares them all once.
ALTER TABLE prices.search_product ADD COLUMN text_hash uuid;
