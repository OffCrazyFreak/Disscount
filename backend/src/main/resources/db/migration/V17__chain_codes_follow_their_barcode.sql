-- A chain's product code follows its current barcode (price platform plan, step 5): a switch retires the code's row on
-- the old barcode's product and adds or revives one on the new barcode's product, so prices and history stay with the
-- barcode they were recorded under. Exactly one row per chain code is current.
ALTER TABLE prices.chain_product ADD COLUMN replaced_on date;

ALTER TABLE prices.chain_product DROP CONSTRAINT uq_chain_product_chain_code;
ALTER TABLE prices.chain_product
    ADD CONSTRAINT uq_chain_product_chain_code_product UNIQUE (chain_id, code, product_id);

CREATE UNIQUE INDEX uq_chain_product_current ON prices.chain_product (chain_id, code) WHERE replaced_on IS NULL;
