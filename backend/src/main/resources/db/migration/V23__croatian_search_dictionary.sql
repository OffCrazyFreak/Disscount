-- Croatian word forms for product search (price platform plan, step 5 D): the hr_HR Hunspell dictionary that the
-- database image adds (db/Dockerfile), folded to the letters search compares, so kruhovi, kruha and kruh meet as kruh.
-- Words it does not know, such as brands, stay as they are.
CREATE TEXT SEARCH DICTIONARY prices.hr_folded (TEMPLATE = ispell, DictFile = hr_folded, AffFile = hr_folded);

CREATE TEXT SEARCH CONFIGURATION prices.hr (COPY = pg_catalog.simple);

ALTER TEXT SEARCH CONFIGURATION prices.hr
    ALTER MAPPING FOR asciiword, asciihword, hword_asciipart, word, hword, hword_part
    WITH prices.hr_folded, pg_catalog.simple;

-- Rows built with the old configuration would miss every lemma; marking the search older than any import makes the
-- worker rebuild it on its next run.
DELETE FROM prices.search_product;
DELETE FROM prices.search_word;
UPDATE prices.search_state SET rebuilt_at = '-infinity';
