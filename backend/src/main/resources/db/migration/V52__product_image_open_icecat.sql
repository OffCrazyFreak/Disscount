-- Open Icecat is a second photo import; its picture addresses cannot be rebuilt from a key, so the row keeps them.
ALTER TABLE app.product_image DROP CONSTRAINT IF EXISTS ck_product_image_source;
ALTER TABLE app.product_image ADD CONSTRAINT ck_product_image_source
    CHECK (source IN ('OPEN_FOOD_FACTS', 'OPEN_ICECAT', 'ADMIN', 'USER'));

ALTER TABLE app.product_image ADD COLUMN source_url varchar(512);
