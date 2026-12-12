import { join } from "node:path";

import type { DuckDBConnection } from "@duckdb/node-api";

import type { IObjectStore } from "../storage/r2.js";

import { quote } from "./sql.js";

// The chain codes the R2 files name rows by.
export async function defineChains(
  duck: DuckDBConnection,
  chains: Map<number, string>,
) {
  const values = [...chains]
    .map(([id, code]) => `(${id}, ${quote(code)})`)
    .join(", ");

  await duck.run(
    `CREATE OR REPLACE TEMP TABLE chains AS SELECT * FROM (VALUES ${values}) AS t(id, code)`,
  );
}

// The day's changes with every price column and the codes that name them, sorted by product and store, as zstd
// Parquet in R2: the per-store history past Postgres's 90 days (price platform plan, Storage).
export async function uploadDayHistory(
  duck: DuckDBConnection,
  store: IObjectStore,
  tmpDir: string,
  dataDate: string,
  key: string,
) {
  const path = join(tmpDir, "changes.parquet");

  await duck.run(`COPY (
      SELECT DATE ${quote(dataDate)} AS data_date, ch.code AS chain, st.code AS store_code, pr.code AS product_code, pr.key AS product_key, c.kind,
             c.price AS price_cents, c.special AS special_cents, c.unit AS unit_price_cents, c.best30 AS best_price_30_cents,
             c.anchor AS anchor_price_cents, c.anchor_date AS anchor_price_date, c.available, c.sale_type AS special_sale_type
      FROM changes c
      JOIN chains ch ON ch.id = c.chain_id
      JOIN codes st ON st.kind = 'store' AND st.id = c.store
      JOIN codes pr ON pr.kind IN ('product', 'retired') AND pr.id = c.cp
      ORDER BY pr.key, st.code
    ) TO ${quote(path)} (FORMAT parquet, COMPRESSION zstd)`);

  await store.putFile(key, path, "application/vnd.apache.parquet");
}

// Rows left out of the day or hidden as suspect, with the reason and the median they were held against: a record of
// each chain's publishing errors (board 8 idea for DZS and the State Inspectorate).
export async function uploadDayRejects(
  duck: DuckDBConnection,
  store: IObjectStore,
  tmpDir: string,
  dataDate: string,
  key: string,
) {
  const path = join(tmpDir, "rejects.parquet");

  await duck.run(`COPY (
      SELECT DATE ${quote(dataDate)} AS data_date, ch.code AS chain, r.store_code, r.product_code, r.reason,
             r.price AS price_cents, r.special AS special_cents, r.anchor AS anchor_price_cents, r.median AS median_cents
      FROM rejected r
      JOIN chains ch ON ch.id = r.chain_id
      ORDER BY ch.code, r.product_code, r.store_code
    ) TO ${quote(path)} (FORMAT parquet, COMPRESSION zstd)`);

  await store.putFile(key, path, "application/vnd.apache.parquet");
}
