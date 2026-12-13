-- cijene.dev listed some Tommy stores twice, once with a leading space in the code, and the hours sync saved both. The
-- store list now comes from our price data, which has only the trimmed codes (#867), so a row keyed by a code with
-- spaces can never be read again. One row per trimmed code stays: the trimmed one, else the first variant.
DELETE FROM web.store_hours a
USING web.store_hours b
WHERE a.chain_code = b.chain_code
  AND btrim(a.store_code) = btrim(b.store_code)
  AND a.store_code <> btrim(a.store_code)
  AND (b.store_code = btrim(b.store_code) OR b.store_code < a.store_code);
--> statement-breakpoint
UPDATE web.store_hours SET store_code = btrim(store_code) WHERE store_code <> btrim(store_code);
--> statement-breakpoint
DELETE FROM web.store_hours_overlay a
USING web.store_hours_overlay b
WHERE a.chain_code = b.chain_code
  AND a.date = b.date
  AND btrim(a.store_code) = btrim(b.store_code)
  AND a.store_code <> btrim(a.store_code)
  AND (b.store_code = btrim(b.store_code) OR b.store_code < a.store_code);
--> statement-breakpoint
UPDATE web.store_hours_overlay SET store_code = btrim(store_code) WHERE store_code <> btrim(store_code);
