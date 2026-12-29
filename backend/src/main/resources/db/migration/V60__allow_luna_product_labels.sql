ALTER TABLE catalogue.product_label
    DROP CONSTRAINT product_label_source_check,
    ADD CONSTRAINT product_label_source_check
        CHECK (source IN ('owner', 'builder', 'haiku', 'luna', 'decision1', 'pair', 'local'));
