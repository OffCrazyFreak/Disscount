import { join } from "node:path";

import type { DuckDBConnection } from "@duckdb/node-api";
import type pg from "pg";

import { copyQueryOut } from "../db/copy.js";
import { latestImportedVersion } from "../ledger.js";
import { log } from "../log.js";

import { rebuildChainPrices } from "./chain-prices.js";
import { readCsv } from "./sql.js";
import { appliedVersion } from "./state.js";

// Postgres holds no detail columns, so a rebuilt copy marks them changed once; only the R2 history notices. It also
// holds no suspect prices, so those count as unseen until a plausible price returns.
const CURRENT_PRICES = `
  SELECT c.chain_id, p.chain_product_id, p.store_id, p.price_cents, p.special_cents, p.available, d.data_date
  FROM prices.current_price p
  JOIN prices.chain_product c ON c.id = p.chain_product_id
  JOIN (SELECT chain_id, max(data_date) AS data_date FROM prices.chain_day GROUP BY chain_id) d ON d.chain_id = c.chain_id`;

// The disk copy must describe the version Postgres last committed; after a crash between the two, or a lost
// volume, it is rebuilt from Postgres.
export async function ensureStateMatches(
  client: pg.PoolClient,
  duck: DuckDBConnection,
  tmpDir: string,
  historyOnly = false,
) {
  const latest = await latestImportedVersion(client);
  const applied = await appliedVersion(duck);

  if (latest === applied) {
    return;
  }

  // The backfill keeps no current prices to rebuild from.
  if (historyOnly) {
    throw new Error(
      `the backfill's disk copy (${applied}) no longer matches its database (${latest}); start again from empty ones`,
    );
  }

  log.warn("rebuilding the price state from Postgres", { latest, applied });

  const path = join(tmpDir, "current-prices.csv");

  await copyQueryOut(client, CURRENT_PRICES, path);
  await duck.run("BEGIN");
  await duck.run("DELETE FROM state");

  // A copy that is only behind keeps its medians; an empty side means a restore or a new copy, where ids may differ.
  if (!latest || !applied) {
    await duck.run("DELETE FROM peer_median");
    await duck.run("DELETE FROM chain_size");
  }

  await duck.run(`INSERT INTO state
    SELECT chain_id::SMALLINT, chain_product_id::INTEGER, store_id::INTEGER, price_cents::INTEGER, special_cents::INTEGER,
           NULL, NULL, NULL, NULL, CASE available WHEN 't' THEN true WHEN 'f' THEN false END, NULL, false,
           price_cents::INTEGER, special_cents::INTEGER, data_date::DATE
    FROM ${readCsv(path)}`);
  await rebuildChainPrices(client, duck, tmpDir);
  await duck.run("DELETE FROM meta");

  if (latest) {
    await duck.run("INSERT INTO meta VALUES ($1)", [latest]);
  }

  await duck.run("COMMIT");
  await duck.run("CHECKPOINT");
}
