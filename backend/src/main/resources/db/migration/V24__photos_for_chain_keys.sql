-- Products without a usable barcode have chain-scoped keys such as konzum:12345, up to 50 characters as in
-- prices.product, so their photos, photo sets and listings need the same room as a barcode had.
ALTER TABLE app.product_image ALTER COLUMN ean TYPE character varying(50);
ALTER TABLE app.product_image_set ALTER COLUMN ean TYPE character varying(50);
ALTER TABLE app.product_chain_listing ALTER COLUMN ean TYPE character varying(50);
