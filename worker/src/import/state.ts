import { mkdir } from "node:fs/promises";
import { join } from "node:path";

import { DuckDBInstance, type DuckDBConnection } from "@duckdb/node-api";

// The last known value of every store price, on the worker's disk. Postgres keeps only what the app reads, so the
// day's diff needs this copy; it is rebuilt from Postgres whenever it no longer matches the last applied version.
const PRICE_COLUMNS = `chain_id SMALLINT, cp INTEGER, store INTEGER, price INTEGER, special INTEGER, unit INTEGER,
  best30 INTEGER, anchor INTEGER, anchor_date DATE, available BOOLEAN, sale_type VARCHAR`;

export async function openState(workDir: string) {
  const dir = join(workDir, "state");

  await mkdir(join(dir, "tmp"), { recursive: true });

  const instance = await DuckDBInstance.create(join(dir, "prices.duckdb"), {
    memory_limit: "384MB",
    threads: "2",
    temp_directory: join(dir, "tmp"),
    preserve_insertion_order: "true",
  });
  const duck = await instance.connect();

  await duck.run(
    `CREATE TABLE IF NOT EXISTS state (${PRICE_COLUMNS}, last_seen DATE)`,
  );
  await duck.run("CREATE TABLE IF NOT EXISTS meta (applied VARCHAR)");
  await duck.run(`CREATE OR REPLACE TABLE day (${PRICE_COLUMNS})`);
  await duck.run(
    "CREATE OR REPLACE TABLE codes (chain_id SMALLINT, kind VARCHAR, id INTEGER, code VARCHAR, key VARCHAR)",
  );

  return {
    duck,
    close() {
      try {
        duck.closeSync();
      } finally {
        instance.closeSync();
      }
    },
  };
}

export async function appliedVersion(
  duck: DuckDBConnection,
): Promise<string | null> {
  const rows = (await duck.runAndReadAll("SELECT applied FROM meta")).getRows();

  return (rows[0]?.[0] as string | undefined) ?? null;
}
