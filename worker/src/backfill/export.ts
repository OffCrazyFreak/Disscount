import { join } from "node:path";

import type pg from "pg";

import { copyQueryOut } from "../db/copy.js";

// Named by chain, product code and product key, which the target database maps to its own ids.
export const EXPORTS = {
  history: {
    file: "chain-price-history.csv",
    columns: [
      "chain",
      "code",
      "key",
      "data_date",
      "avg_cents",
      "min_cents",
      "max_cents",
      "stores",
    ],
    query: `SELECT c.code AS chain, cp.code, p.key, h.data_date, h.avg_cents, h.min_cents, h.max_cents, h.stores
      FROM prices.chain_price_history h
      JOIN prices.chain_product cp ON cp.id = h.chain_product_id
      JOIN prices.chain c ON c.id = cp.chain_id
      JOIN prices.product p ON p.id = cp.product_id`,
    order: "1, 2, 3, 4",
  },
  days: {
    file: "chain-day.csv",
    columns: [
      "chain",
      "data_date",
      "archive_updated",
      "price_rows",
      "stores",
      "partial",
    ],
    query: `SELECT c.code AS chain, d.data_date, d.archive_updated, d.price_rows, d.stores, d.partial
      FROM prices.chain_day d JOIN prices.chain c ON c.id = d.chain_id`,
    order: "1, 2",
  },
};

export async function exportBackfill(pool: pg.Pool, dir: string) {
  const client = await pool.connect();

  try {
    for (const { file, query, order } of Object.values(EXPORTS)) {
      await copyQueryOut(client, `${query} ORDER BY ${order}`, join(dir, file));
    }
  } finally {
    client.release();
  }
}
