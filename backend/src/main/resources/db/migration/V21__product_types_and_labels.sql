-- Our own product taxonomy and each product's type label (price platform plan, step 5 B and C). The worker loads the
-- taxonomy from its bundled file and the labels from the labelling runs; the backend reads them. Labels cost model and
-- review time to remake, so they live in catalogue, which the backup keeps, keyed by the product key text.

-- About 30 aisles of the shop; "aisle", because "department" already names the 6 legal display groups (NN 132/2026).
CREATE TABLE catalogue.aisle (
    id text PRIMARY KEY CHECK (id ~ '^[a-z0-9-]+$'),
    position smallint NOT NULL,
    name_hr text NOT NULL,
    name_en text NOT NULL,
    taxonomy_version text NOT NULL
);

-- About 300 product types, each in one aisle, with its COICOP 2018 subclass where one fits and Open Food Facts category.
CREATE TABLE catalogue.product_type (
    id text PRIMARY KEY CHECK (id ~ '^[a-z0-9-]+$'),
    aisle_id text NOT NULL REFERENCES catalogue.aisle (id),
    position smallint NOT NULL,
    name_hr text NOT NULL,
    name_en text NOT NULL,
    coicop text,
    off_category text,
    terms_hr text[] NOT NULL DEFAULT '{}',
    taxonomy_version text NOT NULL
);

CREATE INDEX ix_product_type_aisle ON catalogue.product_type (aisle_id);

-- One label per product and taxonomy version. A label from the owner beats one from the builder's review, which beats
-- any model's; probability is a model's own, level the 1 to 3 sureness a Haiku labeller gave.
CREATE TABLE catalogue.product_label (
    product_key text NOT NULL CHECK (length(product_key) BETWEEN 1 AND 50),
    taxonomy_version text NOT NULL,
    type_id text NOT NULL,
    source text NOT NULL CHECK (source IN ('owner', 'builder', 'haiku', 'decision1', 'pair', 'local')),
    level smallint CHECK (level BETWEEN 1 AND 3),
    probability real CHECK (probability BETWEEN 0 AND 1),
    model text NOT NULL,
    labelled_on date NOT NULL,
    PRIMARY KEY (product_key, taxonomy_version)
);

CREATE INDEX ix_product_label_type ON catalogue.product_label (taxonomy_version, type_id);
