-- How many of the chain's files in a row left out a code's current barcode (price platform plan, step 5). Lidl and Spar
-- list some codes with a different barcode on alternate days, so a code moves to a new barcode only after 7 files
-- without its current one, as a store price is delisted after a week. A day with no file does not count.
ALTER TABLE prices.chain_product ADD COLUMN missing_files smallint NOT NULL DEFAULT 0;
