import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { fixtureArchive } from "../test/archive.js";
import { startPricesDatabase } from "../test/postgres.js";
import { archiveVersion, runDeps } from "../test/run-deps.js";

import { runOnce } from "./run.js";
import { importVersion } from "./import-version.js";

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
  workDir = await mkdtemp(join(tmpdir(), "worker-history-"));
  await pool.query(
    "TRUNCATE prices.price_change, prices.price_group, prices.price_group_state, prices.price_group_check, prices.current_price, prices.chain_price_history, prices.chain_day, prices.archive_version, prices.import_run, prices.chain_product, prices.product, prices.store, prices.chain CASCADE",
  );
});

function importDay(date: string, zip: string) {
  return runOnce(
    runDeps({
      pool,
      workDir,
      today: date,
      archives: [archiveVersion(date)],
      zip,
    }),
  );
}

// "<day> <chain product code> <average> <lowest> <highest> <stores>", a dash for no price.
async function history() {
  const result = await pool.query<{ row: string }>(`
    SELECT concat_ws(' ', to_char(h.data_date, 'MM-DD'), c.code, coalesce(h.avg_cents::text, '-'),
                     coalesce(h.min_cents::text, '-'), coalesce(h.max_cents::text, '-'), h.stores) AS row
    FROM prices.chain_price_history h
    JOIN prices.chain_product c ON c.id = h.chain_product_id
    ORDER BY 1`);

  return result.rows.map(({ row }) => row);
}

async function chainDays() {
  const result = await pool.query<{ row: string }>(`
    SELECT concat_ws(' ', to_char(d.data_date, 'MM-DD'), c.code, d.partial) AS row
    FROM prices.chain_day d JOIN prices.chain c ON c.id = d.chain_id ORDER BY 1`);

  return result.rows.map(({ row }) => row);
}

function alphaOnly(prices: string) {
  return fixtureArchive("day2", async (dir) => {
    await rm(join(dir, "beta"), { recursive: true });
    await writeFile(join(dir, "alpha", "prices.csv"), prices);
  });
}

const HEADER =
  "store_id,product_id,price,unit_price,best_price_30,anchor_price,special_price,available,special_sale_type,anchor_price_date";

describe("chain price history", { timeout: 30_000 }, () => {
  it("records each chain product's average over its stores, then only what moved", async () => {
    await importDay("2026-12-01", await fixtureArchive("day1"));
    await importDay("2026-12-02", await fixtureArchive("day2"));

    expect(await history()).toEqual([
      "12-01 P1 125 120 130 3",
      "12-01 P2 99 99 99 1",
      "12-02 P1 120 110 130 2",
      "12-02 P2 97 95 99 2",
    ]);
  });

  it("records a product no store sells any more, and nothing for a chain missing from the archive", async () => {
    await importDay("2026-12-01", await fixtureArchive("day1"));
    await importDay(
      "2026-12-02",
      await alphaOnly(
        `${HEADER}\nS1,P1,1.20,,,,,0,,\nS1,P2,0.99,,,,,1,,\nS2,P1,1.25,,,,,0,,\nS9,P1,1.30,,,,,0,,\n`,
      ),
    );

    expect(await history()).toEqual([
      "12-01 P1 125 120 130 3",
      "12-01 P2 99 99 99 1",
      "12-02 P1 - - - 0",
    ]);
    expect(await chainDays()).toEqual([
      "12-01 alpha f",
      "12-01 beta t",
      "12-02 alpha f",
    ]);
  });

  it("marks a partial file on its chain's day", async () => {
    await importDay("2026-12-01", await fixtureArchive("day1"));
    await importDay(
      "2026-12-02",
      await alphaOnly(`${HEADER}\nS9,P1,1.30,,,,,,,\n`),
    );

    expect(await chainDays()).toContain("12-02 alpha t");
    expect((await history()).filter((row) => row.startsWith("12-02"))).toEqual(
      [],
    );
  });

  it("marks a second partial file in a row, judged against the chain's usual size", async () => {
    await importDay("2026-12-01", await fixtureArchive("day1"));
    await importDay(
      "2026-12-02",
      await alphaOnly(`${HEADER}\nS9,P1,1.30,,,,,,,\n`),
    );
    await importDay(
      "2026-12-03",
      await alphaOnly(`${HEADER}\nS9,P1,1.30,,,,,,,\n`),
    );

    expect(await chainDays()).toContain("12-03 alpha t");
  });

  it("marks a day whose every price is hidden as partial", async () => {
    await importDay("2026-12-01", await fixtureArchive("day1"));
    await importDay(
      "2026-12-02",
      await alphaOnly(
        `${HEADER}\nS1,P1,0.00,,,,,1,,\nS1,P2,0.00,,,,,1,,\nS2,P1,0.00,,,,,1,,\nS9,P1,0.00,,,,,,,\n`,
      ),
    );

    expect(await chainDays()).toContain("12-02 alpha t");
  });

  it("continues from Postgres's rows after the disk copy is lost", async () => {
    await importDay("2026-12-01", await fixtureArchive("day1"));
    await rm(join(workDir, "state"), { recursive: true, force: true });
    await importDay("2026-12-02", await fixtureArchive("day1"));

    expect(await history()).toHaveLength(2);
  });

  it("reads an archive from before the special price column", async () => {
    await importDay(
      "2025-05-15",
      await alphaOnly(
        "store_id,product_id,price,unit_price,best_price_30,anchor_price\nS1,P1,1.20,,,\nS2,P1,1.30,,,\n",
      ),
    );

    expect(await history()).toEqual(["05-15 P1 125 120 130 2"]);
  });

  it("keeps only history and the ledger in the backfill", async () => {
    const zip = await fixtureArchive("day1");
    const deps = runDeps({
      pool,
      workDir,
      today: "2026-12-01",
      archives: [archiveVersion("2026-12-01")],
      zip,
    });

    await importVersion(archiveVersion("2026-12-01"), {
      ...deps,
      historyOnly: true,
    });

    const counts = await pool.query(
      "SELECT (SELECT count(*) FROM prices.current_price)::int AS prices, (SELECT count(*) FROM prices.archive_version)::int AS versions",
    );

    expect(counts.rows[0]).toEqual({ prices: 0, versions: 1 });
    expect(await history()).toHaveLength(2);
  });
});
