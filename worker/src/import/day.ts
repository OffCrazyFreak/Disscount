import { join } from "node:path";

import type { DuckDBConnection } from "@duckdb/node-api";

import { readCsv } from "./sql.js";

// A value too large for an integer of cents (Metro's unit price of 29,625,000.00 on 2026-12-06) becomes empty instead of failing the day.
function cents(column: string): string {
  return `TRY_CAST(round(TRY_CAST(nullif(trim(${column}), '') AS DECIMAL(18, 2)) * 100) AS INTEGER)`;
}

// One chain's price rows in integer ids and cents. A store and product listed twice keeps its first row, as
// cijene.dev's import does (senko/cijene-api#120); a row without a usable price, store or product is left out.
export async function loadChainDay(
  duck: DuckDBConnection,
  csvDir: string,
  chain: string,
  chainId: number,
): Promise<{ rows: number; kept: number }> {
  const path = join(csvDir, chain, "prices.csv");

  await duck.run(
    `CREATE OR REPLACE TABLE raw AS SELECT * FROM ${readCsv(path)}`,
  );

  const before = Number(
    (await duck.runAndReadAll("SELECT count(*) FROM day")).getRows()[0]![0],
  );

  await duck.run(`INSERT INTO day
    SELECT ${chainId}::SMALLINT, p.id, s.id, ${cents("r.price")}, ${cents("r.special_price")}, ${cents("r.unit_price")},
           ${cents("r.best_price_30")}, ${cents("r.anchor_price")}, TRY_CAST(r.anchor_price_date AS DATE),
           CASE trim(r.available) WHEN '1' THEN true WHEN '0' THEN false END, nullif(trim(r.special_sale_type), '')
    FROM (SELECT *, row_number() OVER (PARTITION BY store_id, product_id ORDER BY rowid) AS n FROM (SELECT rowid, * FROM raw)) r
    JOIN map_store s ON s.code = r.store_id
    JOIN map_product p ON p.code = r.product_id
    WHERE r.n = 1 AND ${cents("r.price")} IS NOT NULL`);

  const rows = Number(
    (await duck.runAndReadAll("SELECT count(*) FROM raw")).getRows()[0]![0],
  );
  const after = Number(
    (await duck.runAndReadAll("SELECT count(*) FROM day")).getRows()[0]![0],
  );

  await duck.run("DROP TABLE raw");

  return { rows, kept: after - before };
}
