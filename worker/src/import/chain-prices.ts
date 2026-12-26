import { join } from "node:path";

import type { DuckDBConnection } from "@duckdb/node-api";
import type pg from "pg";

import { copyQueryOut } from "../db/copy.js";

import { quote, readCsv } from "./sql.js";

// What Postgres holds for today's chains once the day is applied: the next disk copy without its hidden prices.
// Averaged as /v1/products/{key} averages current prices.
function afterDay(chain: number | null) {
  return `
  SELECT chain_id, cp, round(avg(cents))::INTEGER AS avg, min(cents) AS min, max(cents) AS max, count(*)::INTEGER AS stores
  FROM (
    SELECT chain_id, cp, least(price, coalesce(nullif(special, 0), price)) AS cents FROM state_next
    WHERE chain_id = ${chain ?? "NULL"} AND NOT suspect AND available IS DISTINCT FROM false)
  GROUP BY chain_id, cp`;
}

// Each chain product of today's chains whose average, range or store count moved since its last row, and a row with
// no price for one no store sells any more. A chain missing from the archive gets no row; charts break there.
// One chain at a time, for the same memory reason as computeChanges.
export async function computeChainPrices(duck: DuckDBConnection) {
  await duck.run(
    `CREATE OR REPLACE TABLE chain_price_changes AS ${chainPriceChanges(null)}`,
  );

  const chains = (
    await duck.runAndReadAll("SELECT DISTINCT chain_id FROM day")
  ).getRows();

  for (const [chainId] of chains) {
    await duck.run(
      `INSERT INTO chain_price_changes ${chainPriceChanges(Number(chainId))}`,
    );
  }
}

function chainPriceChanges(chain: number | null) {
  return `WITH now AS (${afterDay(chain)}),
    last AS (SELECT * FROM chain_price_last WHERE chain_id = ${chain ?? "NULL"})
    SELECT coalesce(n.chain_id, l.chain_id) AS chain_id, coalesce(n.cp, l.cp) AS cp, n.avg, n.min, n.max,
           coalesce(n.stores, 0) AS stores
    FROM now n FULL JOIN last l ON l.cp = n.cp
    WHERE n.avg IS DISTINCT FROM l.avg OR n.min IS DISTINCT FROM l.min OR n.max IS DISTINCT FROM l.max
       OR coalesce(n.stores, 0) IS DISTINCT FROM l.stores`;
}

// Runs inside the disk copy's own advance, after Postgres committed the rows.
export async function advanceChainPrices(duck: DuckDBConnection) {
  await duck.run(
    "DELETE FROM chain_price_last WHERE cp IN (SELECT cp FROM chain_price_changes)",
  );
  await duck.run(
    "INSERT INTO chain_price_last SELECT chain_id, cp, avg, min, max, stores FROM chain_price_changes WHERE stores > 0",
  );
}

// Inside the day's transaction, after the staged rows were copied in; a later version of the same day overwrites its rows.
export async function writeChainPrices(
  client: pg.PoolClient,
  dataDate: string,
) {
  await client.query(
    `INSERT INTO prices.chain_price_history (chain_product_id, data_date, avg_cents, min_cents, max_cents, stores)
     SELECT cp, $1::date, avg, min, max, stores FROM stage_chain_price
     ON CONFLICT (chain_product_id, data_date) DO UPDATE
       SET avg_cents = EXCLUDED.avg_cents, min_cents = EXCLUDED.min_cents, max_cents = EXCLUDED.max_cents,
           stores = EXCLUDED.stores`,
    [dataDate],
  );
}

export const CHAIN_PRICE_COLUMNS = ["cp", "avg", "min", "max", "stores"];

export async function exportChainPrices(duck: DuckDBConnection, path: string) {
  await duck.run(
    `COPY (SELECT ${CHAIN_PRICE_COLUMNS.join(", ")} FROM chain_price_changes ORDER BY cp) TO ${quote(path)} (FORMAT csv, HEADER true)`,
  );
}

// A rebuilt disk copy takes each chain product's newest row from Postgres, so the next day compares with what it holds.
export async function rebuildChainPrices(
  client: pg.PoolClient,
  duck: DuckDBConnection,
  tmpDir: string,
) {
  const path = join(tmpDir, "chain-price-last.csv");

  await copyQueryOut(
    client,
    `SELECT c.chain_id, h.chain_product_id, h.avg_cents, h.min_cents, h.max_cents, h.stores
     FROM (SELECT DISTINCT ON (chain_product_id) * FROM prices.chain_price_history
           ORDER BY chain_product_id, data_date DESC) h
     JOIN prices.chain_product c ON c.id = h.chain_product_id
     WHERE h.stores > 0`,
    path,
  );
  await duck.run("DELETE FROM chain_price_last");
  await duck.run(`INSERT INTO chain_price_last
    SELECT chain_id::SMALLINT, chain_product_id::INTEGER, avg_cents::INTEGER, min_cents::INTEGER, max_cents::INTEGER,
           stores::INTEGER
    FROM ${readCsv(path)}`);
}
