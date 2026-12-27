import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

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
  workDir = await mkdtemp(join(tmpdir(), "worker-zeros-"));
  await pool.query(
    "TRUNCATE prices.price_change, prices.price_group, prices.price_group_state, prices.price_group_check, prices.current_price, prices.chain_price_history, prices.chain_day, prices.archive_version, prices.import_run, prices.chain_product, prices.product, prices.store, prices.chain CASCADE",
  );
});

// 30 codes starting with a zero, and 105, whose zero-prefixed twin 0105 is another product.
const ZERO_CODES = Array.from({ length: 30 }, (_, i) => `0${100 + i}`);
const GOOD = [...ZERO_CODES.map((code) => [code, "3.00"]), ["105", "1.00"]];
const STRIPPED = ZERO_CODES.map((code) => [code.slice(1), "3.00"]);

async function importDay(date: string, rows: string[][]) {
  const zip = await fixtureArchive("day1", async (dir) => {
    await rm(join(dir, "beta"), { recursive: true });
    await writeFile(
      join(dir, "alpha", "products.csv"),
      [
        "product_id,barcode,name,brand,category,unit,quantity",
        ...rows.map(([code]) => `${code},,ITEM ${code},,,kom,1`),
      ].join("\n") + "\n",
    );
    await writeFile(
      join(dir, "alpha", "prices.csv"),
      [
        "store_id,product_id,price,unit_price,best_price_30,anchor_price",
        ...rows.map(([code, price]) => `S1,${code},${price},,,`),
      ].join("\n") + "\n",
    );
  });

  await runOnce(
    runDeps({
      pool,
      workDir,
      today: date,
      archives: [archiveVersion(date)],
      zip,
      store: createMemoryStore(),
    }),
  );
}

async function priceOf105(): Promise<number | undefined> {
  const { rows } = await pool.query<{ price_cents: number }>(
    `SELECT p.price_cents FROM prices.current_price p JOIN prices.chain_product c ON c.id = p.chain_product_id
     WHERE c.code = '105'`,
  );

  return rows[0]?.price_cents;
}

async function importedDays(): Promise<string[]> {
  const { rows } = await pool.query<{ day: string }>(
    "SELECT to_char(data_date, 'MM-DD') AS day FROM prices.chain_day ORDER BY 1",
  );

  return rows.map(({ day }) => day);
}

describe(
  "a file whose codes lost their leading zeros",
  { timeout: 120_000 },
  () => {
    it("is left out, so no code takes its zero-prefixed twin's price", async () => {
      await importDay("2026-12-01", GOOD);
      await importDay("2026-12-02", STRIPPED);

      expect(await priceOf105()).toBe(100);
      expect(await importedDays()).toEqual(["12-01"]);

      await importDay("2026-12-03", GOOD);

      expect(await importedDays()).toEqual(["12-01", "12-03"]);
    });

    it("is told from a chain that sells both a code and its shorter twin", async () => {
      const both = [
        ...GOOD,
        ...ZERO_CODES.slice(0, 20).map((code) => [code.slice(1), "2.00"]),
      ];
      const codes = new Map(both.map((row) => [row[0], row]));

      await importDay("2026-12-01", [...codes.values()]);
      await importDay("2026-12-02", [...codes.values()]);

      expect(await importedDays()).toEqual(["12-01", "12-02"]);
    });

    it("is left out too when it holds the whole codes beside the shortened ones", async () => {
      await importDay("2026-12-01", GOOD);
      await importDay("2026-12-02", [
        ...GOOD.filter(([code]) => code !== "105"),
        ...STRIPPED,
      ]);

      expect(await importedDays()).toEqual(["12-01"]);
    });

    it("is still left out after a week without any file", async () => {
      await importDay("2026-12-01", GOOD);
      await importDay("2026-12-02", STRIPPED);
      await importDay("2026-12-10", STRIPPED);

      expect(await priceOf105()).toBe(100);
    });

    it("is imported as published for good after 7 such files in a row", async () => {
      await importDay("2026-12-01", GOOD);

      for (const day of ["02", "03", "04", "05", "06", "07", "08"]) {
        await importDay(`2026-12-${day}`, STRIPPED);
      }

      expect(await importedDays()).toEqual(["12-01"]);

      await importDay("2026-12-09", STRIPPED);
      await importDay("2026-12-10", STRIPPED);

      expect(await priceOf105()).toBe(300);
      expect(await importedDays()).toEqual(["12-01", "12-09", "12-10"]);
    });
  },
);
