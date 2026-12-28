-- What shoppers see instead of a store's brand column, which often holds a filler, an importer or the title's first word.
CREATE TABLE catalogue.brand_label (
    brand text PRIMARY KEY,
    -- Null hides the brand.
    label text CHECK (btrim(label) <> ''),
    -- A company name counts as a brand only on products whose store title names it too.
    only_in_title boolean NOT NULL DEFAULT false,
    CHECK (label IS NOT NULL OR NOT only_in_title)
);

-- The product page must tell a hidden brand from one no store gave.
ALTER TABLE prices.search_product ADD COLUMN brand_labelled boolean NOT NULL DEFAULT false;
