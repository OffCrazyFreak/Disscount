-- Only batches explicitly activated by the name loader can affect search.
CREATE TABLE catalogue.product_name_batch (
    batch_id text PRIMARY KEY,
    file_sha256 text NOT NULL,
    sample_keys text[] NOT NULL,
    recipe text NOT NULL,
    sample_size integer NOT NULL CHECK (sample_size >= 100),
    acceptable integer NOT NULL CHECK (acceptable >= 0),
    wrong integer NOT NULL CHECK (wrong >= 0),
    CHECK (acceptable + wrong <= sample_size),
    CHECK (acceptable * 100.0 >= sample_size * 95 AND wrong * 100.0 <= sample_size * 2),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    active boolean NOT NULL DEFAULT false,
    changed_at timestamptz
);

CREATE TABLE catalogue.product_name_candidate (
    batch_id text NOT NULL REFERENCES catalogue.product_name_batch,
    product_key text NOT NULL,
    original_name text NOT NULL,
    original_brand text,
    name text NOT NULL,
    brand text,
    model text NOT NULL,
    provisional boolean NOT NULL,
    reason text NOT NULL,
    input_hash text NOT NULL,
    source_hash text NOT NULL,
    raw_size text,
    PRIMARY KEY (batch_id, product_key)
);

-- The dev operator records approval of the preview on the target database only.
CREATE TABLE catalogue.product_name_approval (
    file_sha256 text PRIMARY KEY,
    approved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    database_name text NOT NULL DEFAULT current_database()
);

-- Compute only for the candidate keys, even when the catalogue has millions of store rows.
CREATE VIEW catalogue.product_name_inputs AS
SELECT p.key AS product_key,
       encode(sha256(convert_to(jsonb_agg(jsonb_build_array(cp.id, cp.chain_id, cp.code, cp.name,
           cp.brand, cp.quantity, cp.unit, cp.size_amount, cp.size_unit) ORDER BY cp.id)::text, 'UTF8')), 'hex') AS source_hash
FROM prices.product p
JOIN prices.chain_product cp ON cp.product_id = p.id AND cp.replaced_on IS NULL
WHERE NOT EXISTS (SELECT FROM catalogue.current_link l WHERE l.member_key=p.key OFFSET 0)
  AND NOT EXISTS (SELECT FROM catalogue.current_link l WHERE l.product_key=p.key OFFSET 0)
GROUP BY p.key;

-- Switching a batch off restores the best remaining candidate without overwriting later corrections.
CREATE VIEW catalogue.current_product_name AS
SELECT DISTINCT ON (c.product_key) c.*
FROM catalogue.product_name_candidate c JOIN catalogue.product_name_batch b USING (batch_id)
JOIN LATERAL (SELECT source_hash FROM catalogue.product_name_inputs WHERE product_key=c.product_key OFFSET 0) i ON i.source_hash=c.source_hash
WHERE b.active
ORDER BY c.product_key, c.provisional, b.created_at DESC, c.batch_id DESC;

ALTER TABLE prices.search_product ADD COLUMN name_batch text;
