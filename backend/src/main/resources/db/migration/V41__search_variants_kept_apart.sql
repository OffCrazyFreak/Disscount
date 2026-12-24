-- The special variants products hold ("bez laktoz"), a few hundred short texts. The backend read all 541 MB of
-- search_product to list them after every rebuild and deploy, while other searches waited (2.6 s on dev, 2026-12-24).
CREATE TABLE prices.search_variant (
    variant text PRIMARY KEY
);

INSERT INTO prices.search_variant SELECT DISTINCT unnest(variants) FROM prices.search_product;

-- The worker rebuilds the table in its new row order on its next run.
UPDATE prices.search_state SET rebuilt_at = '-infinity';
