import type { DuckDBConnection } from "@duckdb/node-api";

import { quote } from "./sql.js";

const CARRY_DAYS = 3;
// The window both the weak-file rule here and the partial-file rule in diff.ts judge a chain's usual size by.
export const RECENT_DAYS = 7;
const USUAL_SHARE_PERCENT = 85;

// No shelf price in the 29-day archive reached 50,000 EUR (Metro's 29,625 EUR oven was the highest), so anything at
// 100,000 EUR or more is a typo, sale or not (owner, 2026-12-09: "Only over 100,000 EUR (Recommended)").
export const PRICE_CAP_CENTS = 10_000_000;

// The lower median of each chain product's shown price over its stores, counted once per distinct price so the
// window sorts a few million rows instead of every store price.
const TODAY_MEDIANS = `
  WITH counted AS (
    SELECT chain_id, cp, least(price, coalesce(special, price)) AS shown, count(*) AS n FROM day
    WHERE available IS NOT false AND least(price, coalesce(special, price)) > 0
      AND greatest(price, coalesce(special, 0)) < ${PRICE_CAP_CENTS}
    GROUP BY ALL),
  running AS (
    SELECT *, sum(n) OVER (PARTITION BY cp ORDER BY shown) AS below, sum(n) OVER (PARTITION BY cp) AS total
    FROM counted)
  SELECT r.chain_id, r.cp, p.key, min(r.shown) FILTER (WHERE r.below * 2 >= r.total) AS median, max(r.total) AS stores
  FROM running r JOIN codes p ON p.kind = 'product' AND p.id = r.cp GROUP BY ALL`;

// Builds the day's chain and product medians. A chain's file is weak when it is missing or holds under 85% of its
// median day over the last 7 days; its medians then come from its last full day for up to 3 days, so a late
// or half file does not flip other chains' prices between hidden and shown (owner, 2026-12-08: "Keep last median 3 days").
export async function buildMedians(
  duck: DuckDBConnection,
  dataDate: string,
  minPeers: number,
) {
  const date = `DATE ${quote(dataDate)}`;

  await duck.run(
    `CREATE OR REPLACE TEMP TABLE today_median AS ${TODAY_MEDIANS}`,
  );
  await duck.run(`CREATE OR REPLACE TEMP TABLE weak AS
    WITH usual AS (
      SELECT chain_id, median(rows) AS n FROM chain_size
      WHERE data_date < ${date} AND data_date >= ${date} - ${RECENT_DAYS} GROUP BY chain_id),
    present AS (SELECT chain_id, count(*) AS n FROM day GROUP BY chain_id)
    SELECT p.chain_id FROM present p JOIN usual u USING (chain_id) WHERE p.n * 100 < u.n * ${USUAL_SHARE_PERCENT}
    UNION SELECT DISTINCT chain_id FROM peer_median WHERE chain_id NOT IN (SELECT chain_id FROM present)`);
  await duck.run(`CREATE OR REPLACE TEMP TABLE chain_median AS
    WITH carried AS (
      SELECT chain_id, cp, key, median, stores FROM peer_median
      WHERE chain_id IN (SELECT chain_id FROM weak) AND data_date >= ${date} - ${CARRY_DAYS}
        AND median < ${PRICE_CAP_CENTS})
    SELECT * FROM carried
    UNION ALL
    SELECT * FROM today_median
    WHERE chain_id NOT IN (SELECT chain_id FROM weak) OR cp NOT IN (SELECT cp FROM carried)`);
  await duck.run(`CREATE OR REPLACE TEMP TABLE product_median AS
    SELECT key, median(median) AS median FROM chain_median WHERE stores >= ${minPeers}
    GROUP BY key HAVING count(DISTINCT chain_id) >= ${minPeers}`);
}

// Records each chain's size for the day and keeps each full chain file's medians as the fallback for later weak
// days; a weak file never replaces them. A retried day overwrites its own rows.
export async function rememberPeerMedians(
  duck: DuckDBConnection,
  dataDate: string,
) {
  const date = `DATE ${quote(dataDate)}`;

  await duck.run("BEGIN");
  await duck.run(
    `DELETE FROM chain_size WHERE data_date = ${date} OR data_date < ${date} - 30`,
  );
  await duck.run(
    `INSERT INTO chain_size SELECT chain_id, ${date}, count(*), count(DISTINCT store) FROM day GROUP BY chain_id`,
  );
  await duck.run(`DELETE FROM peer_median
    WHERE chain_id IN (SELECT DISTINCT chain_id FROM day WHERE chain_id NOT IN (SELECT chain_id FROM weak))`);
  await duck.run(`INSERT INTO peer_median
    SELECT *, ${date} FROM today_median WHERE chain_id NOT IN (SELECT chain_id FROM weak)`);
  await duck.run("COMMIT");
}
