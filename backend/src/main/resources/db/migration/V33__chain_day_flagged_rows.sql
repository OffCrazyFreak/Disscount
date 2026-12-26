-- Rows carrying the chain's own availability flag, so the worker can warn when a chain stops publishing it.
ALTER TABLE prices.chain_day ADD COLUMN flagged_rows integer;
