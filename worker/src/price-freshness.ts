import type pg from "pg";

// The archive for a day is up by its evening at the latest, so prices from two days ago mean a day was never published.
const STALE_AFTER_DAYS = 2;

// The rebuild follows an import in the same run and takes about 10 minutes.
const REBUILD_WITHIN_HOURS = 2;

const FRESHNESS = `
  SELECT coalesce((SELECT max(data_date) FROM prices.chain_day WHERE price_rows > 0) > $1::date - ${STALE_AFTER_DAYS}, false)
           AS prices_fresh,
         coalesce((SELECT max(imported_at) FROM prices.archive_version)
           > greatest((SELECT max(rebuilt_at) FROM prices.search_state WHERE results_prepared), '-infinity')
           AND (SELECT max(imported_at) FROM prices.archive_version) < now() - interval '${REBUILD_WITHIN_HOURS} hours', false)
           AS search_behind`;

/** What shoppers see that is too old: prices when upstream stopped publishing, search when its rebuild keeps failing. */
export async function stalePrices(
  pool: pg.Pool,
  today: string,
): Promise<string[]> {
  const result = await pool.query<{
    prices_fresh: boolean;
    search_behind: boolean;
  }>(FRESHNESS, [today]);
  const { prices_fresh, search_behind } = result.rows[0]!;

  return [
    ...(prices_fresh ? [] : ["prices"]),
    ...(search_behind ? ["search"] : []),
  ];
}
