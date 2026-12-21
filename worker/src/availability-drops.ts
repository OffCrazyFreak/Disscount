import type pg from "pg";

// A chain whose newest imported day has no availability flag while its day before had some. The import then shows
// every price as available, as with Bipa's files from 2026-12-12 (owner, 2026-12-21: "Add the warning (Recommended)").
const DROPPED = `
  WITH ranked AS (
    SELECT chain_id, flagged_rows, row_number() OVER (PARTITION BY chain_id ORDER BY data_date DESC) AS n
    FROM prices.chain_day)
  SELECT c.code FROM ranked newest
  JOIN ranked before ON before.chain_id = newest.chain_id AND before.n = 2
  JOIN prices.chain c ON c.id = newest.chain_id
  WHERE newest.n = 1 AND newest.flagged_rows = 0 AND before.flagged_rows > 0
  ORDER BY 1`;

export async function availabilityDrops(pool: pg.Pool): Promise<string[]> {
  const result = await pool.query<{ code: string }>(DROPPED);

  return result.rows.map((row) => row.code);
}
