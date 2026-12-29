-- Chain-scoped keys such as konzum:12345 run up to the 50 characters prices.product allows.
ALTER TABLE app.product_image ALTER COLUMN ean TYPE character varying(50);
ALTER TABLE app.product_image_set ALTER COLUMN ean TYPE character varying(50);
ALTER TABLE app.product_chain_listing ALTER COLUMN ean TYPE character varying(50);
