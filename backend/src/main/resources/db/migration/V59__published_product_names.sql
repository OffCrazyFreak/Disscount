-- Names the live site shows without a review batch (#920): a release load from dev and the worker's nightly cleaning.
CREATE TABLE catalogue.published_name (
    product_key text NOT NULL,
    -- 'nightly-<day>' or the release load's own id, which unpublishing names.
    load_id text NOT NULL,
    source_hash text NOT NULL,
    original_name text NOT NULL,
    original_brand text,
    -- Null when the nightly checks held the answer back: the store's name stays and the product is not asked again.
    name text,
    brand text,
    model text NOT NULL,
    -- The dev review batch a loaded name came from, so one method or source can be withdrawn.
    source_batch text,
    published_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (product_key, load_id)
);

CREATE INDEX published_name_load ON catalogue.published_name (load_id);

-- The load that added a label, so unpublishing it takes the label back.
ALTER TABLE catalogue.brand_label ADD COLUMN load_id text;

-- One row a day: the requests spent, and whether too few answers passed for any to be shown.
CREATE TABLE catalogue.name_night (
    day date PRIMARY KEY,
    requests integer NOT NULL DEFAULT 0,
    passed integer NOT NULL DEFAULT 0,
    held integer NOT NULL DEFAULT 0,
    blocked boolean NOT NULL DEFAULT false,
    -- When the day's shown names last changed; search is rebuilt until it is newer.
    changed_at timestamptz
);

-- An approved batch still outranks a published name for the same store name and brand.
CREATE OR REPLACE VIEW catalogue.current_product_name AS
SELECT DISTINCT ON (n.product_key, n.original_name, n.original_brand)
       n.batch_id, n.product_key, n.original_name, n.original_brand, n.name, n.brand, n.model, n.provisional,
       n.reason, n.input_hash, n.source_hash, n.raw_size
FROM (
    SELECT 0 AS tier, b.created_at AS added_at, c.*
    FROM catalogue.product_name_candidate c JOIN catalogue.product_name_batch b USING (batch_id)
    JOIN catalogue.product_name_approval a ON a.file_sha256=b.file_sha256 AND a.database_name=current_database()
    JOIN catalogue.approved_name_row r ON r.file_sha256=b.file_sha256 AND r.product_key=c.product_key
        AND r.row_hash=sha256(convert_to((to_jsonb(c)-'batch_id')::text, 'UTF8'))
    JOIN LATERAL (SELECT source_hash FROM catalogue.product_name_inputs WHERE product_key=c.product_key OFFSET 0) i
        ON i.source_hash=c.source_hash
    WHERE b.active
    UNION ALL
    SELECT 1, p.published_at, p.load_id, p.product_key, p.original_name, p.original_brand, p.name, p.brand, p.model,
           true, 'published', '', p.source_hash, NULL
    FROM catalogue.published_name p
    JOIN LATERAL (SELECT source_hash FROM catalogue.product_name_inputs WHERE product_key=p.product_key OFFSET 0) i
        ON i.source_hash=p.source_hash
    WHERE p.name IS NOT NULL
) n
ORDER BY n.product_key, n.original_name, n.original_brand, n.tier, n.provisional, n.added_at DESC, n.batch_id DESC;
