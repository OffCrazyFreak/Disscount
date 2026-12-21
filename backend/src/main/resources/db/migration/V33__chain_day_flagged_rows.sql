-- How many of the day's price rows carry the chain's own availability flag, so the worker can warn when a chain stops
-- publishing it (Bipa did on 2026-12-12); empty for days imported before this column and for backfilled ones.
ALTER TABLE prices.chain_day ADD COLUMN flagged_rows integer;
