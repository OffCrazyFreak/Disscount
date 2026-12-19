-- How many runs in a row the drop gate refused, so a real drop in a chain's store count is accepted on the third run (three
-- weeks for weekly hours, one Thursday to Saturday for the Sunday poll) instead of being refused for good (issue #869).
ALTER TABLE prices.store_hours_run ADD COLUMN rejected_in_a_row integer NOT NULL DEFAULT 0;
