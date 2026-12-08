import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { DuckDBInstance } from "@duckdb/node-api";
import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { fixtureArchive } from "../test/archive.js";
import { createMemoryStore } from "../test/memory-store.js";
import { startPricesDatabase } from "../test/postgres.js";
import { archiveVersion, runDeps } from "../test/run-deps.js";

import { runOnce } from "./run.js";

let container: StartedPostgreSqlContainer;
let pool: pg.Pool;
let workDir: string;

beforeAll(async () => {
  ({ container, pool } = await startPricesDatabase());
}, 120_000);

afterAll(async () => {
  await pool?.end();
  await container?.stop();
}, 60_000);

beforeEach(async () => {
  workDir = await mkdtemp(join(tmpdir(), "worker-codes-"));
  await pool.query(
    "TRUNCATE prices.price_change, prices.current_price, prices.chain_price_history, prices.chain_day, prices.archive_version, prices.import_run, prices.chain_product, prices.product, prices.store, prices.chain CASCADE",
  );
});

const HEADER = "product_id,barcode,name,brand,category,unit,quantity";

// Day 1's alpha prices with the products file replaced.
function alphaProducts(rows: string) {
  return fixtureArchive("day1", async (dir) => {
    await rm(join(dir, "beta"), { recursive: true });
    await writeFile(join(dir, "alpha", "products.csv"), `${HEADER}\n${rows}`);
  });
}

async function importDay(
  date: string,
  rows: string,
  store = createMemoryStore(),
) {
  await runOnce(
    runDeps({
      pool,
      workDir,
      today: date,
      archives: [archiveVersion(date)],
      zip: await alphaProducts(rows),
      store,
    }),
  );
}

// "<kind> <store> <product key>" for each row of a day's R2 change file.
async function changeRows(
  store: ReturnType<typeof createMemoryStore>,
  date: string,
) {
  const [key] = [...store.files.keys()].filter((name) =>
    name.startsWith(`changes/v1/${date}`),
  );
  const dir = await mkdtemp(join(tmpdir(), "worker-codes-read-"));
  const path = join(dir, "day.parquet");

  await writeFile(path, store.files.get(key!)!);

  const duck = await (await DuckDBInstance.create(":memory:")).connect();
  const rows = (
    await duck.runAndReadAll(
      `SELECT concat_ws(' ', kind, store_code, product_key) FROM '${path}' ORDER BY ALL`,
    )
  ).getRows();

  duck.closeSync();
  await rm(dir, { recursive: true });

  return rows.map(([row]) => String(row));
}

// "<code> <product key> <current or the day it was replaced> <stores priced>" per chain product.
async function codes() {
  const result = await pool.query<{ row: string }>(`
    SELECT concat_ws(' ', c.code, p.key, coalesce(to_char(c.replaced_on, 'MM-DD'), 'current'),
                     (SELECT count(*) FROM prices.current_price cp WHERE cp.chain_product_id = c.id)) AS row
    FROM prices.chain_product c JOIN prices.product p ON p.id = c.product_id
    ORDER BY c.code, c.id`);

  return result.rows.map(({ row }) => row);
}

const P2 = "P2,,MLIJEKO,Y,,l,1\n";

describe("a chain's product codes", { timeout: 30_000 }, () => {
  it("move to their new barcode, taking prices along and leaving the old row's history", async () => {
    await importDay("2026-12-01", `P1,3850000000001,KRUH,X,,kom,1\n${P2}`);
    await importDay("2026-12-02", `P1,3850000000002,KRUH,X,,kom,1\n${P2}`);

    expect(await codes()).toEqual([
      "P1 3850000000001 12-02 0",
      "P1 3850000000002 current 3",
      "P2 alpha:P2 current 1",
    ]);

    const history = await pool.query<{ row: string }>(`
      SELECT concat_ws(' ', to_char(h.data_date, 'MM-DD'), p.key, h.stores) AS row
      FROM prices.chain_price_history h
      JOIN prices.chain_product c ON c.id = h.chain_product_id JOIN prices.product p ON p.id = c.product_id
      WHERE c.code = 'P1' ORDER BY 1`);

    expect(history.rows.map(({ row }) => row)).toEqual([
      "12-01 3850000000001 3",
      "12-02 3850000000001 0",
      "12-02 3850000000002 3",
    ]);
  });

  it("end the old barcode's store prices in the day's history file", async () => {
    const store = createMemoryStore();

    await importDay("2026-12-01", `P1,3850000000001,KRUH,X,,kom,1\n${P2}`);
    await importDay(
      "2026-12-02",
      `P1,3850000000002,KRUH,X,,kom,1\n${P2}`,
      store,
    );

    expect(await changeRows(store, "2026-12-02")).toEqual([
      "new S1 3850000000002",
      "new S2 3850000000002",
      "new S9 3850000000002",
      "removed S1 3850000000001",
      "removed S2 3850000000001",
      "removed S9 3850000000001",
    ]);
  });

  it("keep a barcode the file still lists, whatever the row order", async () => {
    await importDay(
      "2026-12-01",
      `P1,3850000000001,KRUH,X,,kom,1\nP1,3850000000002,KRUH,X,,kom,1\n${P2}`,
    );
    await importDay(
      "2026-12-02",
      `P1,3850000000002,KRUH,X,,kom,1\nP1,3850000000001,KRUH,X,,kom,1\n${P2}`,
    );

    expect(await codes()).toEqual([
      "P1 3850000000001 current 3",
      "P2 alpha:P2 current 1",
    ]);
  });

  it("keep their last barcode when the file drops it", async () => {
    await importDay("2026-12-01", `P1,3850000000001,KRUH,X,,kom,1\n${P2}`);
    await importDay("2026-12-02", `P1,,KRUH,X,,kom,1\n${P2}`);

    expect(await codes()).toEqual([
      "P1 3850000000001 current 3",
      "P2 alpha:P2 current 1",
    ]);
  });

  it("move from no barcode to their first one", async () => {
    await importDay("2026-12-01", `P1,3850000000001,KRUH,X,,kom,1\n${P2}`);
    await importDay(
      "2026-12-02",
      `P1,3850000000001,KRUH,X,,kom,1\nP2,3850000000009,MLIJEKO,Y,,l,1\n`,
    );

    expect(await codes()).toEqual([
      "P1 3850000000001 current 3",
      "P2 alpha:P2 12-02 0",
      "P2 3850000000009 current 1",
    ]);
  });

  it("leave a code without a barcode once the file lists one next to the empty row", async () => {
    await importDay("2026-12-01", `P1,3850000000001,KRUH,X,,kom,1\n${P2}`);
    await importDay(
      "2026-12-02",
      `P1,3850000000001,KRUH,X,,kom,1\nP2,,MLIJEKO,Y,,l,1\nP2,3850000000009,MLIJEKO,Y,,l,1\n`,
    );

    expect(await codes()).toEqual([
      "P1 3850000000001 current 3",
      "P2 alpha:P2 12-02 0",
      "P2 3850000000009 current 1",
    ]);
  });

  it("revive their old row when the barcode switches back", async () => {
    await importDay("2026-12-01", `P1,3850000000001,KRUH,X,,kom,1\n${P2}`);
    await importDay("2026-12-02", `P1,3850000000002,KRUH,X,,kom,1\n${P2}`);
    await importDay("2026-12-03", `P1,3850000000001,KRUH,X,,kom,1\n${P2}`);

    expect(await codes()).toEqual([
      "P1 3850000000001 current 3",
      "P1 3850000000002 12-03 0",
      "P2 alpha:P2 current 1",
    ]);
  });
});
