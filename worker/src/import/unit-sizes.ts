import type { DuckDBConnection } from "@duckdb/node-api";
import type pg from "pg";

import { copyFileIn } from "../db/copy.js";

import { quote } from "./sql.js";

const COLUMNS = ["cp", "size"];

// Cent rounding moves the ratio a little on most price changes, which must not size the product again.
const CHURN_SHARE = 0.005;

// cijene.dev copies the shelf price into a missing unit price (senko/cijene-api#133), so equal ones say nothing. One
// chain at a time, as the diff does, since a median over the whole day's 46M rows would outgrow DuckDB's 384 MB.
export async function exportUnitSizes(duck: DuckDBConnection, path: string) {
  await duck.run(
    "CREATE OR REPLACE TEMP TABLE unit_size (cp INTEGER, size DOUBLE)",
  );

  const chains = (
    await duck.runAndReadAll("SELECT DISTINCT chain_id FROM day")
  ).getRows();

  for (const [chainId] of chains) {
    await duck.run(`INSERT INTO unit_size
      SELECT cp, round(median(price::DOUBLE / unit), 6) FROM day
      WHERE chain_id = ${Number(chainId)} AND unit > 0 AND unit <> price AND NOT suspect GROUP BY cp`);
  }

  await duck.run(
    `COPY (SELECT cp, size FROM unit_size WHERE size > 0 AND size < 100000 ORDER BY cp) TO ${quote(path)} (FORMAT csv, HEADER true)`,
  );
}

// A changed size clears the parser version, so the next sizing run checks the product again.
export async function writeUnitSizes(client: pg.PoolClient, path: string) {
  await client.query(
    "CREATE TEMP TABLE stage_unit_size (cp integer, size numeric) ON COMMIT DROP",
  );
  await copyFileIn(client, "stage_unit_size", COLUMNS, path);
  await client.query(
    `UPDATE prices.chain_product c SET unit_price_size = s.size, sized_version = NULL
     FROM stage_unit_size s
     WHERE c.id = s.cp AND (c.unit_price_size IS NULL OR abs(c.unit_price_size - s.size) > ${CHURN_SHARE} * s.size)`,
  );
}
