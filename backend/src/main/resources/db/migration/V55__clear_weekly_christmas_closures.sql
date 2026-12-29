-- The 2026-12-21 crawl copied Christmas closures into regular Fridays and Saturdays.
-- Keep the dated exceptions and other weekdays. The next valid crawl can fill the unknown days.
-- The worker holds this lock while reading and rebuilding the compact response.
SELECT pg_advisory_xact_lock(7744);

WITH repaired AS (
    UPDATE prices.store_hours
    SET weekly = jsonb_set(
        jsonb_set(weekly, '{4}', coalesce(nullif(weekly -> 4, '[]'::jsonb), 'null'::jsonb), false),
        '{5}', coalesce(nullif(weekly -> 5, '[]'::jsonb), 'null'::jsonb), false
    )
    WHERE source = 'chain'
      AND chain_code IN ('ntl', 'studenac', 'konzum')
      AND verified_at >= TIMESTAMPTZ '2026-12-21 00:00:00 Europe/Zagreb'
      AND verified_at < TIMESTAMPTZ '2026-12-22 00:00:00 Europe/Zagreb'
      AND (weekly -> 4 = '[]'::jsonb OR weekly -> 5 = '[]'::jsonb)
    RETURNING 1
)
DELETE FROM prices.store_hours_compact
WHERE EXISTS (SELECT 1 FROM repaired);
