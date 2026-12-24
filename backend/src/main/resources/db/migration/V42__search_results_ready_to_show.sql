-- Each chain's prices of a product as a result shows them, written by the worker with the search table. Joining them
-- from four tables was most of what a first search read from disk for a rare word. Derived data, like the search table.
CREATE TABLE prices.search_hit (
    key text PRIMARY KEY,
    -- One object per chain with the columns SearchHits.java reads back.
    chains jsonb NOT NULL
);

UPDATE prices.search_state SET rebuilt_at = '-infinity';
