import { join } from "node:path";

import type pg from "pg";

import { copyFileIn } from "../db/copy.js";

import { EXPORTS } from "./export.js";

const STAGE = `
  CREATE TEMP TABLE stage_history (chain text, code text, key text, data_date date, avg_cents integer, min_cents integer,
    max_cents integer, stores integer) ON COMMIT DROP;
  CREATE TEMP TABLE stage_day (chain text, data_date date, archive_updated timestamptz, price_rows integer,
    stores integer, partial boolean) ON COMMIT DROP`;

// Rows before $1, the live import's first history day (on or after its first imported day), which also wrote that
// day's row for every chain product its chains sold. A code and barcode pair the target never saw gets a retired row,
// as the live import would have left it; only a chain the target lacks leaves rows out, and those are counted.
const STATEMENTS = {
  products: `INSERT INTO prices.product (key)
    SELECT DISTINCT s.key FROM stage_history s JOIN prices.chain c ON c.code = s.chain
    WHERE s.data_date < $1 AND NOT EXISTS (SELECT 1 FROM prices.product p WHERE p.key = s.key)`,
  chainProducts: `INSERT INTO prices.chain_product (chain_id, code, product_id, first_seen, replaced_on)
    SELECT c.id, s.code, p.id, min(s.data_date), $1::date
    FROM stage_history s JOIN prices.chain c ON c.code = s.chain JOIN prices.product p ON p.key = s.key
    WHERE s.data_date < $1 AND NOT EXISTS (
      SELECT 1 FROM prices.chain_product cp WHERE cp.chain_id = c.id AND cp.code = s.code AND cp.product_id = p.id)
    GROUP BY c.id, s.code, p.id`,
  history: `INSERT INTO prices.chain_price_history (chain_product_id, data_date, avg_cents, min_cents, max_cents, stores)
    SELECT cp.id, s.data_date, s.avg_cents, s.min_cents, s.max_cents, s.stores
    FROM stage_history s
    JOIN prices.chain c ON c.code = s.chain
    JOIN prices.product p ON p.key = s.key
    JOIN prices.chain_product cp ON cp.chain_id = c.id AND cp.code = s.code AND cp.product_id = p.id
    WHERE s.data_date < $1
    ON CONFLICT (chain_product_id, data_date) DO NOTHING`,
  unknownChains: `SELECT count(*) FROM stage_history s
    WHERE s.data_date < $1 AND NOT EXISTS (SELECT 1 FROM prices.chain c WHERE c.code = s.chain)`,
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
      "a backfill is already loaded here; restore the pre-load backup first (docs/PRICE-WORKER.md, History from before the first import)",
    );
  }
}

async function refuseEmpty(client: pg.PoolClient) {
  const { rows } = await client.query<{ earlier: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM stage_day s JOIN prices.chain c ON c.code = s.chain
       WHERE s.data_date < (SELECT min(data_date) FROM prices.archive_version)) AS earlier`,
  );

  if (!rows[0]?.earlier) {
    throw new Error(
      "the backfill holds no day before this database's first import for a known chain",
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
  fingerprint: string,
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

    const products = (await client.query(STATEMENTS.products, [before]))
      .rowCount;
    const chainProducts = (
      await client.query(STATEMENTS.chainProducts, [before])
    ).rowCount;
    const history = (await client.query(STATEMENTS.history, [before])).rowCount;
    const unknown = await client.query<{ count: string }>(
      STATEMENTS.unknownChains,
      [before],
    );
    const ended = (await client.query(STATEMENTS.ended, [before])).rowCount;
    const days = (await client.query(STATEMENTS.days, [before])).rowCount;

    await client.query(
      "INSERT INTO prices.history_upload (fingerprint) VALUES ($1)",
      [fingerprint],
    );
    await client.query("COMMIT");

    return {
      before,
      products: products ?? 0,
      chainProducts: chainProducts ?? 0,
      history: history ?? 0,
      unknownChains: Number(unknown.rows[0]?.count ?? 0),
      ended: ended ?? 0,
      days: days ?? 0,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}
