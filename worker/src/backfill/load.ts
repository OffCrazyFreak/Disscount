import { join } from "node:path";

import type pg from "pg";

import { copyFileIn } from "../db/copy.js";

import { EXPORTS } from "./export.js";

const STAGE = `
  CREATE TEMP TABLE stage_history (chain text, code text, data_date date, avg_cents integer, min_cents integer,
    max_cents integer, stores integer) ON COMMIT DROP;
  CREATE TEMP TABLE stage_day (chain text, data_date date, archive_updated timestamptz, price_rows integer,
    stores integer, partial boolean) ON COMMIT DROP`;

// Rows before $1, the live import's first history day (on or after its first imported day), which also wrote that
// day's row for every chain product its chains sold.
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
  // A product the backfill still priced but that no store sold on its chain's first live day gets no live row, so it
  // ends there; without it a chart would carry the backfill's last price on.
  ended: `INSERT INTO prices.chain_price_history (chain_product_id, data_date, avg_cents, min_cents, max_cents, stores)
    SELECT last.chain_product_id, live.first_day, NULL, NULL, NULL, 0
    FROM (SELECT DISTINCT ON (chain_product_id) chain_product_id, stores FROM prices.chain_price_history
          WHERE data_date < $1 ORDER BY chain_product_id, data_date DESC) last
    JOIN prices.chain_product cp ON cp.id = last.chain_product_id
    JOIN (SELECT chain_id, min(data_date) AS first_day FROM prices.chain_day WHERE data_date >= $1 GROUP BY chain_id) live
      ON live.chain_id = cp.chain_id
    WHERE last.stores > 0 AND NOT EXISTS (
      SELECT 1 FROM prices.chain_price_history h
      WHERE h.chain_product_id = last.chain_product_id AND h.data_date BETWEEN $1 AND live.first_day)
    ON CONFLICT (chain_product_id, data_date) DO NOTHING`,
  days: `INSERT INTO prices.chain_day (chain_id, data_date, archive_updated, price_rows, stores, partial)
    SELECT c.id, s.data_date, s.archive_updated, s.price_rows, s.stores, s.partial OR s.price_rows = 0
    FROM stage_day s JOIN prices.chain c ON c.code = s.chain
    WHERE s.data_date < $1
    ON CONFLICT (chain_id, data_date) DO UPDATE SET partial = EXCLUDED.partial`,
};

export type BackfillCounts = Record<keyof typeof STATEMENTS, number> & {
  before: string;
};

// A first load puts rows on days the live import also covers, so a second one could not find the boundary again.
// Only a load writes chain days before the first imported day, and every load writes some (refuseEmpty).
async function refuseRepeat(client: pg.PoolClient) {
  const { rows } = await client.query<{ loaded: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM prices.chain_day
       WHERE data_date < (SELECT min(data_date) FROM prices.archive_version)) AS loaded`,
  );

  if (rows[0]?.loaded) {
    throw new Error(
      "a backfill is already loaded here; delete its rows first (docs/PRICE-WORKER.md, History from before the first import)",
    );
  }
}

async function refuseEmpty(client: pg.PoolClient) {
  const { rows } = await client.query<{ earlier: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM stage_day
       WHERE data_date < (SELECT min(data_date) FROM prices.archive_version)) AS earlier`,
  );

  if (!rows[0]?.earlier) {
    throw new Error(
      "the backfill holds no day before this database's first import",
    );
  }
}

async function firstHistoryDay(client: pg.PoolClient) {
  const { rows } = await client.query<{ first: string | null }>(
    `SELECT to_char(min(data_date), 'YYYY-MM-DD') AS first FROM prices.chain_price_history
     WHERE data_date >= (SELECT min(data_date) FROM prices.archive_version)`,
  );
  const first = rows[0]?.first;

  if (!first) {
    throw new Error(
      "this database has no history of its own yet; let the import write a day first",
    );
  }

  return first;
}

// One transaction, once per environment.
export async function loadBackfill(
  client: pg.PoolClient,
  dir: string,
): Promise<BackfillCounts> {
  await refuseRepeat(client);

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
    await refuseEmpty(client);

    const history = (await client.query(STATEMENTS.history, [before])).rowCount;
    const unknown = await client.query<{ count: string }>(
      STATEMENTS.unknownCodes,
      [before],
    );
    const ended = (await client.query(STATEMENTS.ended, [before])).rowCount;
    const days = (await client.query(STATEMENTS.days, [before])).rowCount;

    await client.query("COMMIT");

    return {
      before,
      history: history ?? 0,
      unknownCodes: Number(unknown.rows[0]?.count ?? 0),
      ended: ended ?? 0,
      days: days ?? 0,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}
