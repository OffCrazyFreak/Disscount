-- Each chain's prices of a product as a result shows them, written by the worker with the search table. Joining them
-- from four tables was most of what a first search read from disk for a rare word. Derived data, like the search table.
CREATE TABLE prices.search_hit (
    key text PRIMARY KEY,
    -- One object per chain with the columns SearchHits.java reads back.
    chains jsonb NOT NULL
);

-- True only when the rebuild also filled search_hit: a rolled back worker rebuilds without knowing the table.
ALTER TABLE prices.search_state ADD COLUMN results_prepared boolean NOT NULL DEFAULT false;

UPDATE prices.search_state SET rebuilt_at = '-infinity';
