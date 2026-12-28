import { mkdir } from "node:fs/promises";
import { join } from "node:path";

import type pg from "pg";
import { importedVersions, versionId, type ILedgerEntry } from "../ledger.js";
import { DuckDBInstance, type DuckDBConnection } from "@duckdb/node-api";

// The last known value of every store price, on the worker's disk. Postgres keeps only what the app reads, so the
// day's diff needs this copy; it is rebuilt from Postgres whenever it no longer matches the last applied version.
const PRICE_COLUMNS = `chain_id SMALLINT, cp INTEGER, store INTEGER, price INTEGER, special INTEGER, unit INTEGER,
  best30 INTEGER, anchor INTEGER, anchor_date DATE, available BOOLEAN, sale_type VARCHAR, suspect BOOLEAN`;

// A copy written before the suspect columns existed is dropped with its version, so the import rebuilds it from Postgres.
async function dropOutdatedState(duck: DuckDBConnection) {
  const columns = (
    await duck.runAndReadAll(
      "SELECT column_name FROM information_schema.columns WHERE table_name = 'state'",
    )
  ).getRows();

  if (columns.length > 0 && !columns.some(([name]) => name === "shown_price")) {
    await duck.run("DROP TABLE state");
    await duck.run("DELETE FROM meta");
  }
}

export async function openState(workDir: string) {
  const dir = join(workDir, "state");

  await mkdir(join(dir, "tmp"), { recursive: true });

  const instance = await DuckDBInstance.create(join(dir, "prices.duckdb"), {
    memory_limit: "384MB",
    threads: "2",
    temp_directory: join(dir, "tmp"),
    preserve_insertion_order: "true",
  });
  let duck: DuckDBConnection;

  try {
    duck = await instance.connect();
  } catch (error) {
    instance.closeSync();
    throw error;
  }

  function close() {
    try {
      duck.closeSync();
    } finally {
      instance.closeSync();
    }
  }

  // The next version in the same run opens this file again, which an instance left open would lock.
  try {
    await duck.run("CREATE TABLE IF NOT EXISTS meta (applied VARCHAR)");
    await dropOutdatedState(duck);
    // A day that failed after preparing the next copy left it behind; it is rebuilt from the current one.
    await duck.run("DROP TABLE IF EXISTS state_next");
    await duck.run(
      `CREATE TABLE IF NOT EXISTS state (${PRICE_COLUMNS}, shown_price INTEGER, shown_special INTEGER, last_seen DATE)`,
    );
    await duck.run(
      "CREATE TABLE IF NOT EXISTS peer_median (chain_id SMALLINT, cp INTEGER, key VARCHAR, median INTEGER, stores BIGINT, data_date DATE)",
    );
    await duck.run(
      "CREATE TABLE IF NOT EXISTS chain_size (chain_id SMALLINT, data_date DATE, rows BIGINT)",
    );
    await duck.run(
      "ALTER TABLE chain_size ADD COLUMN IF NOT EXISTS stores BIGINT",
    );
    await duck.run(
      "CREATE TABLE IF NOT EXISTS chain_price_last (chain_id SMALLINT, cp INTEGER, avg INTEGER, min INTEGER, max INTEGER, stores INTEGER)",
    );
    await duck.run(`CREATE OR REPLACE TABLE day (${PRICE_COLUMNS})`);
    await duck.run(
      "CREATE OR REPLACE TABLE codes (chain_id SMALLINT, kind VARCHAR, id INTEGER, code VARCHAR, key VARCHAR)",
    );
    await duck.run(
      `CREATE OR REPLACE TABLE rejected (chain_id SMALLINT, store_code VARCHAR, product_code VARCHAR, reason VARCHAR,
       price INTEGER, special INTEGER, anchor INTEGER, median INTEGER)`,
    );
  } catch (error) {
    // The setup error says what went wrong; a failing close must not replace it.
    try {
      close();
    } catch {}
    throw error;
  }

  return { duck, close };
}

export async function appliedVersion(
  duck: DuckDBConnection,
): Promise<string | null> {
  const rows = (await duck.runAndReadAll("SELECT applied FROM meta")).getRows();

  return (rows[0]?.[0] as string | undefined) ?? null;
}

// A rejected archive or a crash can leave these two small tables ahead of Postgres.
// Keep their previous contents until the ledger proves the corresponding import committed.
export async function checkpointCodeHolds(
  client: pg.PoolClient,
  duck: DuckDBConnection,
  entry: ILedgerEntry,
) {
  await duck.run("CREATE TABLE IF NOT EXISTS hold_version (version VARCHAR)");
  await duck.run(
    "CREATE TABLE IF NOT EXISTS held_store (chain VARCHAR, since DATE, data_date DATE, code VARCHAR)",
  );
  await duck.run(
    "CREATE TABLE IF NOT EXISTS stripped_file (chain VARCHAR, data_date DATE)",
  );
  const version = (
    await duck.runAndReadAll("SELECT version FROM hold_version")
  ).getRows()[0]?.[0];
  const restore =
    typeof version === "string" &&
    !(await importedVersions(client, [version.slice(0, 10)])).has(version);

  await duck.run("BEGIN");
  try {
    for (const table of ["held_store", "stripped_file"]) {
      if (restore)
        await duck.run(
          `CREATE OR REPLACE TABLE ${table} AS SELECT * FROM previous_${table}`,
        );
      else
        await duck.run(
          `CREATE OR REPLACE TABLE previous_${table} AS SELECT * FROM ${table}`,
        );
    }
    await duck.run("DELETE FROM hold_version");
    await duck.run("INSERT INTO hold_version VALUES ($1)", [versionId(entry)]);
    await duck.run("COMMIT");
  } catch (error) {
    await duck.run("ROLLBACK");
    throw error;
  }
}
