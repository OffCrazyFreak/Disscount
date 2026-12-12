-- A product link cannot carry a slash or a space in a key (owner, 2026-12-12: "Safe key at import"), and the worker
-- now turns each run of them in a chain's own code into a dash, so keys made before move to that spelling here.
CREATE FUNCTION pg_temp.safe_key(key text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
    SELECT split_part(key, ':', 1) || ':' || regexp_replace(
        regexp_replace(substr(key, strpos(key, ':') + 1), '^[[:space:]]+|[[:space:]]+$', '', 'g'),
        '[[:space:]/]+', '-', 'g')
$$;

-- A safe spelling some other product already holds keeps its old key rather than merge two products here.
CREATE TEMP TABLE renamed ON COMMIT DROP AS
SELECT p.key AS old_key, pg_temp.safe_key(p.key) AS new_key
FROM prices.product p
WHERE p.key LIKE '%:%' AND p.key ~ '[[:space:]/]'
  AND NOT EXISTS (SELECT 1 FROM prices.product o WHERE o.key = pg_temp.safe_key(p.key));

UPDATE prices.product p SET key = r.new_key FROM renamed r WHERE p.key = r.old_key;
UPDATE prices.search_product s SET key = r.new_key FROM renamed r WHERE s.key = r.old_key;
-- Labels and photo sets are kept even for keys without a product, so a row can already sit on the new spelling.
UPDATE catalogue.product_label l SET product_key = r.new_key FROM renamed r
WHERE l.product_key = r.old_key AND NOT EXISTS (
    SELECT 1 FROM catalogue.product_label n WHERE n.product_key = r.new_key AND n.taxonomy_version = l.taxonomy_version);
UPDATE catalogue.product_link l SET member_key = r.new_key FROM renamed r WHERE l.member_key = r.old_key;
UPDATE catalogue.product_link l SET product_key = r.new_key FROM renamed r WHERE l.product_key = r.old_key;
UPDATE app.shopping_list_item i SET ean = r.new_key FROM renamed r WHERE i.ean = r.old_key;
UPDATE app.product_image i SET ean = r.new_key FROM renamed r WHERE i.ean = r.old_key;
UPDATE app.product_image_set i SET ean = r.new_key FROM renamed r
WHERE i.ean = r.old_key AND NOT EXISTS (SELECT 1 FROM app.product_image_set n WHERE n.ean = r.new_key);
UPDATE app.watchlist_item w SET product_api_id = r.new_key FROM renamed r
WHERE w.product_api_id = r.old_key AND NOT EXISTS (
    SELECT 1 FROM app.watchlist_item n WHERE n.user_id = w.user_id AND n.product_api_id = r.new_key
      AND n.watch_type = w.watch_type AND n.deleted_at IS NULL);
