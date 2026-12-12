-- Product links (price platform plan, step 5): several product keys that are one product, such as a barcode a chain
-- replaced. The worker writes them and the backend only reads them (db/database-roles.sql). They are verdicts nothing
-- can rebuild, so they live outside the prices schema, whose data the backup skips, and key on the product key text,
-- because prices.product ids differ per environment and change when prices are rebuilt from R2.
CREATE SCHEMA IF NOT EXISTS catalogue;

-- Append-only: the newest row per member key is its link, and a row pointing a key at itself ends an earlier link.
-- product_key is the product's main key. A link covers the member's whole history; from_day records when it was
-- decided to start, for review.
CREATE TABLE catalogue.product_link (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    member_key text NOT NULL CHECK (length(member_key) BETWEEN 1 AND 50),
    product_key text NOT NULL CHECK (length(product_key) BETWEEN 1 AND 50),
    method text NOT NULL CHECK (method IN ('owner', 'builder')),
    score real CHECK (score BETWEEN 0 AND 1),
    from_day date NOT NULL,
    note text,
    recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX ix_product_link_member ON catalogue.product_link (member_key, id);
CREATE INDEX ix_product_link_product ON catalogue.product_link (product_key);

-- Each key's newest link, written so a filter on either key reaches the indexes above.
CREATE VIEW catalogue.current_link AS
SELECT l.member_key, l.product_key
FROM catalogue.product_link l
WHERE l.member_key <> l.product_key
  AND l.id = (SELECT max(n.id) FROM catalogue.product_link n WHERE n.member_key = l.member_key);

-- A main key is never a member and a member never a main key, so a lookup needs one step and every key of a product
-- answers alike.
CREATE FUNCTION catalogue.refuse_link_chains() RETURNS trigger
    LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS
$$
BEGIN
    IF NEW.member_key <> NEW.product_key AND (
        EXISTS (SELECT 1 FROM catalogue.current_link WHERE member_key = NEW.product_key)
        OR EXISTS (SELECT 1 FROM catalogue.current_link WHERE product_key = NEW.member_key)) THEN
        RAISE EXCEPTION 'link % to % would chain two links; link to the main key instead',
            NEW.member_key, NEW.product_key;
    END IF;

    RETURN NEW;
END
$$;

CREATE TRIGGER refuse_link_chains BEFORE INSERT ON catalogue.product_link
    FOR EACH ROW EXECUTE FUNCTION catalogue.refuse_link_chains();
