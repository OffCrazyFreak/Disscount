import type pg from "pg";

// Within a week, so a catch-up run that imports several unflagged days still reports the drop.
const DROP_WINDOW_DAYS = 7;

// A chain whose newest full file has no availability flag while one of its files in the week before had some; an empty
// or partial file judges nothing, and a chain gone for over a week stops counting.
const DROPPED = `
  WITH newest AS (
    SELECT DISTINCT ON (chain_id) chain_id, data_date, flagged_rows FROM prices.chain_day
    WHERE price_rows > 0 AND NOT partial
    ORDER BY chain_id, data_date DESC)
  SELECT c.code FROM newest n
  JOIN prices.chain c ON c.id = n.chain_id
  WHERE n.flagged_rows = 0
    AND n.data_date >= (SELECT max(data_date) FROM prices.chain_day) - ${DROP_WINDOW_DAYS}
    AND EXISTS (
      SELECT 1 FROM prices.chain_day d
      WHERE d.chain_id = n.chain_id AND d.flagged_rows > 0
        AND d.data_date >= n.data_date - ${DROP_WINDOW_DAYS} AND d.data_date < n.data_date)
  ORDER BY 1`;

export async function availabilityDrops(pool: pg.Pool): Promise<string[]> {
  const result = await pool.query<{ code: string }>(DROPPED);

  return result.rows.map((row) => row.code);
}
