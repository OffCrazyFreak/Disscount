-- How many of the chain's files in a row left out a code's current barcode (price platform plan, step 5). Lidl and Spar
-- list some codes with a different barcode on alternate days, so a code moves to a new barcode only after 7 files
-- without its current one, as a store price is delisted after a week. A day with no file does not count, and
-- missing_on, the data date counted last, keeps a retried or republished day from counting twice.
ALTER TABLE prices.chain_product ADD COLUMN missing_files smallint NOT NULL DEFAULT 0;
ALTER TABLE prices.chain_product ADD COLUMN missing_on date;

-- Codes in the chain's products file of product_codes_on, and in its file of the date before, so a cut-off file (under
-- half of the earlier date's codes) counts no code as left out, also when the same date is retried.
ALTER TABLE prices.chain ADD COLUMN product_codes integer;
ALTER TABLE prices.chain ADD COLUMN product_codes_on date;
ALTER TABLE prices.chain ADD COLUMN product_codes_before integer;
