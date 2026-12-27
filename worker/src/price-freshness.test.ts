import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { startPricesDatabase } from "../test/postgres.js";
import { latestImportedVersion } from "./ledger.js";
import { stalePrices, stalledChains } from "./price-freshness.js";

let container: StartedPostgreSqlContainer;
let pool: pg.Pool;

beforeAll(async () => {
  ({ container, pool } = await startPricesDatabase());
}, 120_000);

afterAll(async () => {
  await pool?.end();
  await container?.stop();
}, 60_000);

// Imported 3 hours ago, with one chain a day behind the other.
beforeEach(async () => {
  await pool.query(`
    DELETE FROM prices.chain_day; DELETE FROM prices.archive_version; DELETE FROM prices.search_state; DELETE FROM prices.price_group_state;
    DELETE FROM prices.chain;
    INSERT INTO prices.chain (id, code, first_seen) OVERRIDING SYSTEM VALUE
    VALUES (1, 'alpha', '2026-12-01'), (2, 'beta', '2026-12-01');
    INSERT INTO prices.chain_day (chain_id, data_date, archive_updated, price_rows, stores)
    VALUES (1, '2026-12-24', now(), 5, 1), (2, '2026-12-23', now(), 5, 1);
    INSERT INTO prices.archive_version (data_date, updated, size, etag, imported_at, chains)
    VALUES ('2026-12-24', now(), 1, NULL, now() - interval '3 hours', '[]');
    INSERT INTO prices.search_state (rebuilt_at, results_prepared) VALUES (now() - interval '2 hours 50 minutes', true)`);
  await matchGroups();
});

async function matchGroups() {
  await pool.query(
    `INSERT INTO prices.price_group_state (version, filled_at) VALUES ($1, now())
     ON CONFLICT (id) DO UPDATE SET version = EXCLUDED.version`,
    [await latestImportedVersion(pool)],
  );
}

describe("stale prices", { timeout: 60_000 }, () => {
  it("names prices once the newest day of any chain is two days old", async () => {
    expect(await stalePrices(pool, "2026-12-25")).toEqual([]);
    expect(await stalePrices(pool, "2026-12-26")).toEqual(["prices"]);
  });

  it("names a chain that stopped for days while another goes on, until it counts as closed", async () => {
    expect(await stalledChains(pool)).toEqual([]);

    for (const [day, stalled] of [
      ["2026-12-26", ["beta"]],
      ["2027-01-02", ["beta"]],
      ["2027-01-03", []],
    ] as const) {
      await pool.query(
        "UPDATE prices.chain_day SET data_date = $1 WHERE chain_id = 1",
        [day],
      );
      expect(await stalledChains(pool)).toEqual(stalled);
    }
  });

  it("counts a day without a single price as not published", async () => {
    await pool.query(
      "UPDATE prices.chain_day SET price_rows = 0 WHERE data_date = '2026-12-24'",
    );

    expect(await stalePrices(pool, "2026-12-25")).toEqual(["prices"]);
  });

  it("names search when no rebuild has prepared results since an import hours ago", async () => {
    await pool.query("UPDATE prices.search_state SET results_prepared = false");
    expect(await stalePrices(pool, "2026-12-24")).toEqual(["search"]);

    await pool.query(
      "UPDATE prices.archive_version SET imported_at = now() - interval '10 minutes'",
    );
    expect(await stalePrices(pool, "2026-12-24")).toEqual([]);
  });

  it("still names search when a new import follows one that waited for hours", async () => {
    await pool.query(`
      UPDATE prices.search_state SET results_prepared = false;
      INSERT INTO prices.archive_version (data_date, updated, size, etag, imported_at, chains)
      VALUES ('2026-12-25', now(), 1, NULL, now() - interval '10 minutes', '[]')`);
    await matchGroups();

    expect(await stalePrices(pool, "2026-12-24")).toEqual(["search"]);
  });

  it("names the price groups while they miss the newest import", async () => {
    await pool.query("UPDATE prices.price_group_state SET version = 'older'");

    expect(await stalePrices(pool, "2026-12-24")).toEqual(["price groups"]);
  });

  it("is stale before anything was imported", async () => {
    await pool.query(
      "DELETE FROM prices.chain_day; DELETE FROM prices.archive_version",
    );

    expect(await stalePrices(pool, "2026-12-24")).toEqual(["prices"]);
  });
});
