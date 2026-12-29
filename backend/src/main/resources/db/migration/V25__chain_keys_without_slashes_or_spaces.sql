-- A product link cannot carry a slash or a space in a key (owner, 2026-12-12: "Safe key at import"), and the worker
-- now turns each run of them in a chain's own code into a dash, so keys made before move to that spelling here.
-- The character class is JavaScript's \s, which the worker uses, as [[:space:]] depends on the database locale.
CREATE FUNCTION pg_temp.safe_key(key text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
    SELECT split_part(key, ':', 1) || ':' || regexp_replace(
        regexp_replace(substr(key, strpos(key, ':') + 1), '^[\s\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+|[\s\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+$', '', 'g'),
        '[\s/\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+', '-', 'g')
$$;

-- A safe spelling another product holds, or two old keys share, renames at most one key, so no two products merge.
CREATE TEMP TABLE renamed ON COMMIT DROP AS
SELECT old_key, new_key FROM (
    SELECT p.key AS old_key, pg_temp.safe_key(p.key) AS new_key,
           row_number() OVER (PARTITION BY pg_temp.safe_key(p.key) ORDER BY p.key) AS nth
    FROM prices.product p
    WHERE p.key LIKE '%:%' AND p.key <> pg_temp.safe_key(p.key)
      AND NOT EXISTS (SELECT 1 FROM prices.product o WHERE o.key = pg_temp.safe_key(p.key))) candidates
WHERE nth = 1;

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
