import type pg from "pg";

import { isChainScopedBarcode } from "./product-key.js";

interface IRelink {
  current_id: number;
  earlier_id: number;
  key: string;
}

// Codes on their chain key whose file gives them no number today, next to each earlier row of theirs on a barcode, the
// one priced last first. A code the file gives a barcode or an in-store number goes where the import's own rules say.
// OFFSET 0 keeps the lookup by code per row: stale statistics made the planner scan a whole chain per row (2026-12-21).
const CANDIDATES = `
  SELECT c.id AS current_id, o.id AS earlier_id, q.key
  FROM prices.chain_product c
  JOIN prices.product p ON p.id = c.product_id
  CROSS JOIN LATERAL (
    SELECT e.id, e.product_id, e.first_seen FROM prices.chain_product e
    WHERE e.chain_id = c.chain_id AND e.code = c.code AND e.id <> c.id OFFSET 0) o
  JOIN prices.product q ON q.id = o.product_id
  WHERE c.chain_id = $1 AND c.replaced_on IS NULL AND position(':' IN p.key) > 0
    AND position(':' IN q.key) = 0
    AND NOT EXISTS (SELECT 1 FROM stage_product s WHERE s.code = c.code AND s.barcode ~ '^\\s*[0-9]{8,}\\s*$')
  ORDER BY c.id,
           (SELECT max(h.data_date) FROM prices.chain_price_history h WHERE h.chain_product_id = o.id) DESC NULLS LAST,
           o.first_seen DESC, o.id DESC`;

/**
 * Switches codes that went from a barcode to their chain key only because the file stopped giving a barcode back to
 * their last barcode, as an empty barcode keeps the last one (owner, 2026-12-08: "Relink from history"; Roto's file lost
 * its barcodes on 2026-11-19). Runs every import, after the day's products file is staged, and finds nothing once they
 * are back.
 */
export async function relinkToLastBarcode(
  client: pg.PoolClient,
  chainId: number,
  dataDate: string,
): Promise<number> {
  const candidates = await client.query<IRelink>(CANDIDATES, [chainId]);
  const relinks = new Map<number, number>();

  for (const row of candidates.rows) {
    if (!relinks.has(row.current_id) && !isChainScopedBarcode(row.key)) {
      relinks.set(row.current_id, row.earlier_id);
    }
  }

  if (relinks.size === 0) {
    return 0;
  }

  // Retired first, because only one row per code may be current.
  await client.query(
    "UPDATE prices.chain_product SET replaced_on = $2::date WHERE id = ANY($1::integer[])",
    [[...relinks.keys()], dataDate],
  );
  await client.query(
    "UPDATE prices.chain_product SET replaced_on = NULL, missing_files = 0, missing_on = NULL WHERE id = ANY($1::integer[])",
    [[...relinks.values()]],
  );

  return relinks.size;
}
