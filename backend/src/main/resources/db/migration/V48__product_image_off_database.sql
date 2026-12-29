-- Which Open * Facts database a photo comes from; null means Open Food Facts itself.
ALTER TABLE app.product_image ADD COLUMN off_database varchar(16);

ALTER TABLE app.product_image ADD CONSTRAINT ck_product_image_off_database
    CHECK (off_database IN ('BEAUTY', 'PRODUCTS', 'PET_FOOD'));
