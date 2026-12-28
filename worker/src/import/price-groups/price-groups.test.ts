import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import type pg from "pg";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";

import { fixtureArchive } from "../../../test/archive.js";
import { startPricesDatabase } from "../../../test/postgres.js";
import { archiveVersion, runDeps } from "../../../test/run-deps.js";
import { runOnce } from "../../run.js";

import { groupsAreBehind } from "./group-state.js";

const HEADER =
  "store_id,product_id,price,unit_price,best_price_30,anchor_price,special_price,available,special_sale_type,anchor_price_date";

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
  workDir = await mkdtemp(join(tmpdir(), "worker-groups-"));
  await pool.query(
    "TRUNCATE prices.price_change, prices.current_price, prices.price_group, prices.price_group_state, prices.price_group_check, prices.chain_price_history, prices.chain_day, prices.archive_version, prices.import_run, prices.chain_product, prices.product, prices.store, prices.chain CASCADE",
  );
});

afterEach(() => rm(workDir, { recursive: true, force: true }));

/** Rows as "store,product,price,special,available". */
function alphaPrices(rows: string[]) {
  return fixtureArchive("day1", async (dir) => {
    const lines = rows.map((row) => {
      const [store, product, price, special = "", available = "1"] =
        row.split(",");

      return `${store},${product},${price},,,,${special},${available},,`;
    });

    await writeFile(
      join(dir, "alpha", "prices.csv"),
      [HEADER, ...lines].join("\n") + "\n",
    );
  });
}

async function importDay(date: string, rows: string[], hour?: string) {
  const zip = await alphaPrices(rows);
  const archives = [archiveVersion(date, hour)];

  try {
    await runOnce(runDeps({ pool, workDir, today: date, archives, zip }));
  } finally {
    await rm(dirname(zip), { recursive: true });
  }
}

function idleRun(date: string) {
  return runOnce(
    runDeps({ pool, workDir, today: date, archives: [], zip: "" }),
  );
}

/** Groups as "product price special stores". */
async function groups() {
  const result = await pool.query<{ row: string }>(`
    SELECT concat_ws(' ', c.code, g.price_cents, g.special_cents,
             (SELECT string_agg(s.code, ',' ORDER BY s.code) FROM prices.store s WHERE s.id = ANY(g.store_ids))) AS row
    FROM prices.price_group g JOIN prices.chain_product c ON c.id = g.chain_product_id
    ORDER BY 1`);

  return result.rows.map(({ row }) => row);
}

/** Differences each comparison found, oldest first. */
async function differences() {
  const result = await pool.query<{ differences: number }>(
    "SELECT differences FROM prices.price_group_check ORDER BY checked_at",
  );

  return result.rows.map((row) => row.differences);
}

async function filledAt() {
  const result = await pool.query<{ filled_at: Date }>(
    "SELECT filled_at FROM prices.price_group_state",
  );

  return result.rows[0]!.filled_at.getTime();
}

describe("the price groups", { timeout: 60_000 }, () => {
  it("hold one row per price after a first import, without unavailable or suspect prices", async () => {
    await importDay("2026-12-01", [
      "S1,P1,1.20",
      "S2,P1,1.20,0",
      "S3,P1,1.20,1.00",
      "S4,P1,1.30",
      "S5,P1,1.20,,0",
      "S6,P1,0.00",
    ]);

    expect(await groups()).toEqual([
      "P1 120 0 S1,S2",
      "P1 120 100 S3",
      "P1 130 0 S4",
    ]);
    expect(await groupsAreBehind(pool)).toBe(false);
    expect(await differences()).toEqual([0]);
  });

  it("follow new, changed, unavailable, hidden, shown and removed prices", async () => {
    await importDay("2026-12-01", [
      "S1,P1,1.20",
      "S2,P1,1.20",
      "S3,P1,1.20",
      "S4,P1,1.20",
      "S5,P1,0.00",
      "S1,P2,0.99",
      "S2,P2,0.99",
    ]);
    const filled = await filledAt();

    await importDay("2026-12-02", [
      "S1,P1,1.20",
      "S2,P1,1.10",
      "S3,P1,1.20,,0",
      "S4,P1,0.00",
      "S5,P1,1.20",
      "S6,P1,1.20",
      "S1,P2,0.99",
    ]);

    // S2 is missing from the file, so its price of P2 stays for a week.
    expect(await groups()).toEqual([
      "P1 110 0 S2",
      "P1 120 0 S1,S5,S6",
      "P2 99 0 S1,S2",
    ]);

    await importDay("2026-12-09", [
      "S1,P1,1.20",
      "S2,P1,1.10",
      "S3,P1,1.20",
      "S4,P1,1.20",
      "S5,P1,1.20",
      "S6,P1,1.20",
      "S1,P2,0.99",
    ]);

    expect(await groups()).toEqual([
      "P1 110 0 S2",
      "P1 120 0 S1,S3,S4,S5,S6",
      "P2 99 0 S1",
    ]);
    expect(await differences()).toEqual([0, 0, 0]);
    expect(await filledAt()).toBe(filled);
  });

  it("take a second version of the same day", async () => {
    await importDay("2026-12-01", ["S1,P1,1.20", "S2,P1,1.20"]);
    await importDay("2026-12-01", ["S1,P1,1.20", "S2,P1,1.30"], "15:07");

    expect(await groups()).toEqual(["P1 120 0 S1", "P1 130 0 S2"]);
    expect(await groupsAreBehind(pool)).toBe(false);
    expect(await differences()).toEqual([0, 0]);
  });

  it("are filled by an idle run where prices were imported before there were groups", async () => {
    await importDay("2026-12-01", ["S1,P1,1.20", "S2,P1,1.20"]);
    await pool.query(
      "TRUNCATE prices.price_group, prices.price_group_state, prices.price_group_check",
    );
    expect(await groupsAreBehind(pool)).toBe(true);

    await idleRun("2026-12-01");

    expect(await groups()).toEqual(["P1 120 0 S1,S2"]);
    expect(await groupsAreBehind(pool)).toBe(false);
  });

  it("make the search rebuild once they are filled again", async () => {
    async function rebuiltAt() {
      const result = await pool.query<{ rebuilt_at: Date }>(
        "SELECT rebuilt_at FROM prices.search_state",
      );

      return result.rows[0]!.rebuilt_at.getTime();
    }

    await importDay("2026-12-01", ["S1,P1,1.20"]);
    const afterImport = await rebuiltAt();

    await idleRun("2026-12-01");
    expect(await rebuiltAt()).toBe(afterImport);

    await pool.query("UPDATE prices.price_group_state SET version = 'older'");
    await idleRun("2026-12-01");
    expect(await rebuiltAt()).toBeGreaterThan(afterImport);
  });

  it("are filled before an import that finds them behind, which then updates and compares them", async () => {
    await importDay("2026-12-01", ["S1,P1,1.20", "S1,P2,0.99"]);
    await pool.query(`
      UPDATE prices.price_group_state SET version = 'older', filled_at = '2026-01-01';
      DELETE FROM prices.price_group`);

    await importDay("2026-12-02", ["S1,P1,1.30", "S1,P2,0.99"]);

    expect(await groups()).toEqual(["P1 130 0 S1", "P2 99 0 S1"]);
    expect(await differences()).toEqual([0, 0]);
    expect(await filledAt()).toBeGreaterThan(Date.parse("2026-12-01"));
  });

  it("lose the groups of prices that are gone when they are filled again", async () => {
    await importDay("2026-12-01", ["S1,P1,1.20", "S1,P2,0.99"]);
    await pool.query(`
      DELETE FROM prices.current_price p USING prices.chain_product c WHERE c.id = p.chain_product_id AND c.code = 'P2';
      UPDATE prices.price_group_state SET version = 'older'`);
    await rm(join(workDir, "state"), { recursive: true });

    await idleRun("2026-12-01");

    expect(await groups()).toEqual(["P1 120 0 S1"]);
  });

  it("are filled when the version they name is taken out of the ledger and imported again", async () => {
    await importDay("2026-12-01", ["S1,P1,1.20"]);
    await importDay("2026-12-02", ["S1,P1,1.30"]);
    await pool.query(
      "DELETE FROM prices.archive_version WHERE data_date = '2026-12-02'",
    );

    await importDay("2026-12-02", ["S1,P1,1.40"]);

    expect(await groups()).toEqual(["P1 140 0 S1"]);
    expect(await groupsAreBehind(pool)).toBe(false);
  });

  it("leave an import standing when they cannot be filled", async () => {
    await importDay("2026-12-01", ["S1,P1,1.20"]);
    await pool.query(`
      UPDATE prices.price_group_state SET version = 'older';
      ALTER TABLE prices.price_group ADD CONSTRAINT broken CHECK (price_cents < 100) NOT VALID`);

    try {
      await importDay("2026-12-02", ["S1,P1,1.30"]);
    } finally {
      await pool.query("ALTER TABLE prices.price_group DROP CONSTRAINT broken");
    }

    const runs = await pool.query<{ failures: string[] }>(
      "SELECT failures FROM prices.import_run ORDER BY started_at",
    );

    expect(runs.rows.map(({ failures }) => failures)).toEqual([[], []]);
    expect(await groups()).toEqual(["P1 120 0 S1"]);
    expect(await groupsAreBehind(pool)).toBe(true);
  });

  it("are reported when a list differs from the store prices", async () => {
    const rows = ["S1,P1,1.20", "S2,P1,1.20"];

    await importDay("2026-12-01", rows);
    // Nothing changes on the next day, so only the turn of the product's slice finds the planted store.
    await pool.query(`
      UPDATE prices.price_group SET store_ids = store_ids[1:1];
      UPDATE prices.price_group_check SET slice = (SELECT (min(chain_product_id) + 6) % 7 FROM prices.price_group)`);

    await importDay("2026-12-02", rows);

    expect(await differences()).toEqual([0, 1]);
  });
});
