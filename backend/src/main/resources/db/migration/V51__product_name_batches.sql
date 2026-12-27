-- Staging must leave search unchanged until the operator approves and enables the batch.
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

CREATE TABLE catalogue.approved_name_row (
    file_sha256 text REFERENCES catalogue.product_name_approval,
    product_key text,
    row_hash bytea NOT NULL,
    PRIMARY KEY (file_sha256, product_key)
);

-- Default grants cover all new catalogue tables, including this operator-only record.
DO $$
DECLARE grantee_name name;
BEGIN
    FOR grantee_name IN
        SELECT DISTINCT grantee FROM information_schema.role_table_grants
        WHERE table_schema='catalogue' AND table_name='product_name_approval' AND grantee<>current_user
    LOOP
        EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON catalogue.product_name_approval, catalogue.approved_name_row FROM %I', grantee_name);
        EXECUTE format('REVOKE UPDATE, DELETE ON catalogue.product_name_candidate, catalogue.product_name_batch FROM %I', grantee_name);
        IF has_table_privilege(grantee_name, 'catalogue.product_name_batch', 'INSERT') THEN
            EXECUTE format('GRANT UPDATE(active, changed_at) ON catalogue.product_name_batch TO %I', grantee_name);
        END IF;
    END LOOP;
END $$;

CREATE FUNCTION catalogue.require_name_approval() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF NOT EXISTS (
        SELECT FROM catalogue.product_name_approval
        WHERE file_sha256=NEW.file_sha256 AND database_name=current_database()
    ) THEN
        RAISE EXCEPTION 'Missing product name approval';
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER require_name_approval BEFORE INSERT OR UPDATE ON catalogue.product_name_batch
FOR EACH ROW WHEN (NEW.active) EXECUTE FUNCTION catalogue.require_name_approval();

-- The export hashes the five store columns in this order, sorting the row hashes by byte.
CREATE VIEW catalogue.product_name_inputs AS
SELECT p.key AS product_key,
       encode(sha256(convert_to(string_agg(h.digest, '' ORDER BY h.digest COLLATE "C"), 'UTF8')), 'hex') AS source_hash
FROM prices.product p
JOIN prices.chain_product cp ON cp.product_id = p.id AND cp.replaced_on IS NULL
JOIN prices.chain c ON c.id=cp.chain_id
CROSS JOIN LATERAL (
    SELECT encode(sha256(convert_to(jsonb_build_array(c.code, coalesce(cp.name,''), coalesce(cp.brand,''),
        coalesce(cp.unit,''), coalesce(cp.quantity,''))::text, 'UTF8')), 'hex') AS digest
) h
WHERE NOT EXISTS (SELECT FROM catalogue.current_link l WHERE l.member_key=p.key OFFSET 0)
  AND NOT EXISTS (SELECT FROM catalogue.current_link l WHERE l.product_key=p.key OFFSET 0)
GROUP BY p.key;

-- Switching a batch off restores the best remaining candidate without overwriting later corrections.
CREATE VIEW catalogue.current_product_name AS
SELECT DISTINCT ON (c.product_key, c.original_name, c.original_brand) c.*
FROM catalogue.product_name_candidate c JOIN catalogue.product_name_batch b USING (batch_id)
JOIN catalogue.product_name_approval a ON a.file_sha256=b.file_sha256 AND a.database_name=current_database()
JOIN catalogue.approved_name_row r ON r.file_sha256=b.file_sha256 AND r.product_key=c.product_key
    AND r.row_hash=sha256(convert_to((to_jsonb(c)-'batch_id')::text, 'UTF8'))
JOIN LATERAL (SELECT source_hash FROM catalogue.product_name_inputs WHERE product_key=c.product_key OFFSET 0) i ON i.source_hash=c.source_hash
WHERE b.active
ORDER BY c.product_key, c.original_name, c.original_brand, c.provisional, b.created_at DESC, c.batch_id DESC;

ALTER TABLE prices.search_product ADD COLUMN name_batch text, ADD COLUMN store_name text, ADD COLUMN store_brand text;
