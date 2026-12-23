-- 'rule' marks a link the worker made itself when a chain code changed barcode, so those can be told from reviewed ones.
ALTER TABLE catalogue.product_link
    DROP CONSTRAINT product_link_method_check,
    ADD CONSTRAINT product_link_method_check CHECK (method IN ('owner', 'builder', 'rule'));
