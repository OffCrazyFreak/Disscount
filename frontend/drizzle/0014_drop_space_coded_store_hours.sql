-- cijene.dev listed some Tommy stores twice, once with a leading space in the code, and the hours sync saved both. The
-- store list now comes from our price data, which has only the trimmed codes (#867), so a row keyed by a code with
-- spaces can never be read again. Where no trimmed twin exists the row moves to the trimmed code instead.
DELETE FROM web.store_hours a
WHERE a.store_code <> btrim(a.store_code)
  AND EXISTS (SELECT 1 FROM web.store_hours b WHERE b.chain_code = a.chain_code AND b.store_code = btrim(a.store_code));
--> statement-breakpoint
UPDATE web.store_hours SET store_code = btrim(store_code) WHERE store_code <> btrim(store_code);
--> statement-breakpoint
DELETE FROM web.store_hours_overlay a
WHERE a.store_code <> btrim(a.store_code)
  AND EXISTS (
    SELECT 1 FROM web.store_hours_overlay b
    WHERE b.chain_code = a.chain_code AND b.store_code = btrim(a.store_code) AND b.date = a.date
  );
--> statement-breakpoint
UPDATE web.store_hours_overlay SET store_code = btrim(store_code) WHERE store_code <> btrim(store_code);
