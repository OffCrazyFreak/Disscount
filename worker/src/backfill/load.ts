import { join } from "node:path";

import type pg from "pg";

import { copyFileIn } from "../db/copy.js";

import { EXPORTS } from "./export.js";

const STAGE = `
  CREATE TEMP TABLE stage_history (chain text, code text, data_date date, avg_cents integer, min_cents integer,
    max_cents integer, stores integer) ON COMMIT DROP;
  CREATE TEMP TABLE stage_day (chain text, data_date date, archive_updated timestamptz, price_rows integer,
    stores integer, partial boolean) ON COMMIT DROP`;

// Rows before $1, the live import's first history day, which also wrote that day's anchor for every chain product.
// Codes the first-barcode replay added (docs/PRICE-WORKER.md, section 2) are all known, so a miss is only counted.
const STATEMENTS = {
  history: `INSERT INTO prices.chain_price_history (chain_product_id, data_date, avg_cents, min_cents, max_cents, stores)
    SELECT cp.id, s.data_date, s.avg_cents, s.min_cents, s.max_cents, s.stores
    FROM stage_history s
    JOIN prices.chain c ON c.code = s.chain
    JOIN prices.chain_product cp ON cp.chain_id = c.id AND cp.code = s.code
    WHERE s.data_date < $1
    ON CONFLICT (chain_product_id, data_date) DO NOTHING`,
  unknownCodes: `SELECT count(*) FROM stage_history s
    WHERE s.data_date < $1 AND NOT EXISTS (
      SELECT 1 FROM prices.chain c JOIN prices.chain_product cp ON cp.chain_id = c.id
      WHERE c.code = s.chain AND cp.code = s.code)`,
  days: `INSERT INTO prices.chain_day (chain_id, data_date, archive_updated, price_rows, stores, partial)
    SELECT c.id, s.data_date, s.archive_updated, s.price_rows, s.stores, s.partial
    FROM stage_day s JOIN prices.chain c ON c.code = s.chain
    WHERE s.data_date < $1
    ON CONFLICT (chain_id, data_date) DO UPDATE SET partial = EXCLUDED.partial`,
};

export type BackfillCounts = Record<keyof typeof STATEMENTS, number> & {
  before: string;
};

async function firstHistoryDay(client: pg.PoolClient) {
  const { rows } = await client.query<{ first: string | null }>(
    "SELECT to_char(min(data_date), 'YYYY-MM-DD') AS first FROM prices.chain_price_history",
  );
  const first = rows[0]?.first;

  if (!first) {
    throw new Error(
      "this database has no history of its own yet; let the import write a day first",
    );
  }

  return first;
}

// One transaction, safe to repeat: rows already there are kept.
export async function loadBackfill(
  client: pg.PoolClient,
  dir: string,
): Promise<BackfillCounts> {
  const before = await firstHistoryDay(client);

  await client.query("BEGIN");

  try {
    await client.query(STAGE);
    await copyFileIn(
      client,
      "stage_history",
      EXPORTS.history.columns,
      join(dir, EXPORTS.history.file),
    );
    await copyFileIn(
      client,
      "stage_day",
      EXPORTS.days.columns,
      join(dir, EXPORTS.days.file),
    );

    const history = (await client.query(STATEMENTS.history, [before])).rowCount;
    const unknown = await client.query<{ count: string }>(
      STATEMENTS.unknownCodes,
      [before],
    );
    const days = (await client.query(STATEMENTS.days, [before])).rowCount;

    await client.query("COMMIT");

    return {
      before,
      history: history ?? 0,
      unknownCodes: Number(unknown.rows[0]?.count ?? 0),
      days: days ?? 0,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}
