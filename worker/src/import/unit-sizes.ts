import type { DuckDBConnection } from "@duckdb/node-api";
import type pg from "pg";

import { copyFileIn } from "../db/copy.js";

import { quote } from "./sql.js";

const COLUMNS = ["cp", "size"];

// cijene.dev copies the shelf price into a missing unit price (senko/cijene-api#133), so equal ones say nothing.
export async function exportUnitSizes(duck: DuckDBConnection, path: string) {
  await duck.run(`COPY (
      SELECT cp, round(median(price::DOUBLE / unit), 6) AS size FROM day
      WHERE unit > 0 AND unit <> price AND NOT suspect GROUP BY cp ORDER BY cp
    ) TO ${quote(path)} (FORMAT csv, HEADER true)`);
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
     WHERE c.id = s.cp AND c.unit_price_size IS DISTINCT FROM s.size`,
  );
}
