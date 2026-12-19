import { join } from "node:path";

import type { DuckDBConnection } from "@duckdb/node-api";

import { PRICE_CAP_CENTS } from "./peer-medians.js";
import { readCsv } from "./sql.js";

// A value too large for an integer of cents (Metro's unit price of 29,625,000.00 on 2026-12-06) becomes empty instead of failing the day.
function cents(column: string): string {
  return `TRY_CAST(round(TRY_CAST(nullif(trim(${column}), '') AS DECIMAL(18, 2)) * 100) AS INTEGER)`;
}

// A special price too large for an integer of cents is kept at the cap, so the suspect check hides the row instead
// of showing its regular price as if no special were set.
function specialCents(column: string): string {
  return `CASE WHEN TRY_CAST(nullif(trim(${column}), '') AS DECIMAL(18, 2)) * 100 >= ${PRICE_CAP_CENTS}
               THEN ${PRICE_CAP_CENTS} ELSE nullif(greatest(${cents(column)}, 0), 0) END`;
}

// Unit price is left out: copies that differ only there are pack variants under one code (Lidl), not conflicts.
const COMPARED = ["price", "special_price", "best_price_30", "anchor_price"];

// Archives before 2026-11-16 have no availability, sale type or anchor date, and those before about 2025-05-20 no
// special price; the backfill reads them as empty.
const LATER_COLUMNS = [
  "special_price",
  "available",
  "special_sale_type",
  "anchor_price_date",
];

function compared(alias: string): string {
  return COMPARED.map((column) => `${alias}.${column}`).join(", ");
}

// Rows the day leaves out go to the rejected list with a reason; duplicates only when they disagree with the kept row.
async function recordRejected(duck: DuckDBConnection, chainId: number) {
  await duck.run(`INSERT INTO rejected
    SELECT ${chainId}, r.store_id, r.product_id,
           CASE WHEN r.n > 1 THEN 'duplicate_conflict' WHEN ${cents("r.price")} IS NULL THEN 'no_price' ELSE 'unknown_code' END,
           ${cents("r.price")}, ${cents("r.special_price")}, ${cents("r.anchor_price")}, NULL
    FROM numbered r
    LEFT JOIN numbered f ON r.n > 1 AND f.n = 1 AND f.store_id = r.store_id AND f.product_id = r.product_id
    WHERE CASE WHEN r.n > 1 THEN (${compared("r")}) IS DISTINCT FROM (${compared("f")})
          ELSE ${cents("r.price")} IS NULL
            OR NOT EXISTS (SELECT 1 FROM map_store s WHERE s.code = r.store_id)
            OR NOT EXISTS (SELECT 1 FROM map_product p WHERE p.code = r.product_id) END`);
}

// One chain's price rows in integer ids and cents. A store and product listed twice keeps its first row, as
// cijene.dev's import does (senko/cijene-api#120), with no unit price when the copies disagree on it (owner,
// 2026-12-08: "No unit price"); a special price of 0 means none, as KTC and Eurospin sent it until 2026-11-17.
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

  for (const column of LATER_COLUMNS) {
    await duck.run(
      `ALTER TABLE raw ADD COLUMN IF NOT EXISTS ${column} VARCHAR`,
    );
  }

  await duck.run(`CREATE OR REPLACE TABLE numbered AS
    SELECT *, row_number() OVER (PARTITION BY store_id, product_id ORDER BY rowid) AS n,
           min(${cents("unit_price")}) OVER (PARTITION BY store_id, product_id)
             IS DISTINCT FROM max(${cents("unit_price")}) OVER (PARTITION BY store_id, product_id) AS unit_differs
    FROM (SELECT rowid, * FROM raw)`);
  await duck.run("DROP TABLE raw");

  const before = Number(
    (await duck.runAndReadAll("SELECT count(*) FROM day")).getRows()[0]![0],
  );

  await duck.run(`INSERT INTO day
    SELECT ${chainId}::SMALLINT, p.id, s.id, ${cents("r.price")}, ${specialCents("r.special_price")},
           CASE WHEN NOT r.unit_differs THEN ${cents("r.unit_price")} END,
           ${cents("r.best_price_30")}, ${cents("r.anchor_price")}, TRY_CAST(r.anchor_price_date AS DATE),
           CASE trim(r.available) WHEN '1' THEN true WHEN '0' THEN false END, nullif(trim(r.special_sale_type), ''), false
    FROM numbered r
    JOIN map_store s ON s.code = r.store_id
    JOIN map_product p ON p.code = r.product_id
    WHERE r.n = 1 AND ${cents("r.price")} IS NOT NULL`);
  await recordRejected(duck, chainId);

  const rows = Number(
    (
      await duck.runAndReadAll("SELECT count(*) FROM numbered")
    ).getRows()[0]![0],
  );
  const after = Number(
    (await duck.runAndReadAll("SELECT count(*) FROM day")).getRows()[0]![0],
  );

  await duck.run("DROP TABLE numbered");

  return { rows, kept: after - before };
}
