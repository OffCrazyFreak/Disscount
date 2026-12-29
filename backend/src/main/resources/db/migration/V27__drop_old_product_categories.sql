-- The category pages read our own aisles and types since V26 (price platform plan, step 5, PR 7), so the 33 old
-- categories the photo catalogue sorted products into go (owner, 2026-12-12: "Remove in this PR"). list_uses stays.
DROP INDEX app.idx_product_image_set_category_rank;

ALTER TABLE app.product_image_set DROP COLUMN department;
ALTER TABLE app.product_image_set DROP COLUMN category;
ALTER TABLE app.product_image_set DROP COLUMN taxonomy_version;
