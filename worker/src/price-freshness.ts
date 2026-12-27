import type pg from "pg";

import { groupsAreBehind } from "./import/price-groups/group-state.js";

// The archive for a day is up by its evening at the latest, so prices from two days ago mean a day was never published.
const STALE_AFTER_DAYS = 2;

// The rebuild follows an import in the same run and takes about 10 minutes.
const REBUILD_WITHIN_HOURS = 2;

// A chain may skip a weekend; one gone for longer than the window has closed and stops counting.
const STALLED_AFTER_DAYS = 3;
const STALLED_WINDOW_DAYS = 10;

const STALLED = `
  WITH newest AS (
    SELECT chain_id, max(data_date) AS day FROM prices.chain_day WHERE price_rows > 0 GROUP BY chain_id)
  SELECT c.code FROM newest n
  JOIN prices.chain c ON c.id = n.chain_id
  WHERE (SELECT max(day) FROM newest) - n.day BETWEEN ${STALLED_AFTER_DAYS} AND ${STALLED_WINDOW_DAYS}
  ORDER BY 1`;

const FRESHNESS = `
  SELECT coalesce((SELECT max(data_date) FROM prices.chain_day WHERE price_rows > 0) > $1::date - ${STALE_AFTER_DAYS}, false)
           AS prices_fresh,
         EXISTS (SELECT 1 FROM prices.archive_version
                 WHERE imported_at < now() - interval '${REBUILD_WITHIN_HOURS} hours'
                   AND imported_at > coalesce((SELECT max(rebuilt_at) FROM prices.search_state WHERE results_prepared), '-infinity'))
           AS search_behind`;

/** What shoppers see that is too old: prices when upstream stopped publishing, search when its rebuild keeps failing, and price groups that miss the newest import. */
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
    ...((await groupsAreBehind(pool)) ? ["price groups"] : []),
  ];
}

/** Chains that stopped publishing while the others go on, which the newest day of all chains hides. */
export async function stalledChains(pool: pg.Pool): Promise<string[]> {
  const { rows } = await pool.query<{ code: string }>(STALLED);

  return rows.map(({ code }) => code);
}
