import type pg from "pg";

import type { IHistoryRow } from "./chain-days.js";

// Every barcode of each product: the last row before the first day, whose price still held then, and the rows since.
const HISTORY = `
  WITH codes AS (
    SELECT m.product_key, c.code AS chain, cp.id
    FROM (SELECT k AS product_key, k AS member FROM unnest($1::text[]) AS k
          UNION
          SELECT l.product_key, l.member_key FROM catalogue.current_link l WHERE l.product_key = ANY($1::text[])) m
    JOIN prices.product p ON p.key = m.member
    JOIN prices.chain_product cp ON cp.product_id = p.id
    JOIN prices.chain c ON c.id = cp.chain_id)
  SELECT codes.product_key AS "productKey", codes.chain, codes.id AS "codeId", h.data_date::text AS date,
         h.avg_cents AS "avgCents", h.min_cents AS "minCents", h.stores
  FROM codes
  CROSS JOIN LATERAL (
    (SELECT * FROM prices.chain_price_history a
     WHERE a.chain_product_id = codes.id AND a.data_date <= $2 ORDER BY a.data_date DESC LIMIT 1)
    UNION ALL
    (SELECT * FROM prices.chain_price_history b
     WHERE b.chain_product_id = codes.id AND b.data_date > $2 AND b.data_date <= $3)) h
  ORDER BY codes.product_key, codes.chain, h.data_date, codes.id`;

export async function readHistory(
  client: pg.PoolClient,
  productKeys: string[],
  from: string,
  to: string,
): Promise<Map<string, IHistoryRow[]>> {
  const { rows } = await client.query<IHistoryRow & { productKey: string }>(
    HISTORY,
    [productKeys, from, to],
  );

  return Map.groupBy(rows, (row) => row.productKey);
}
