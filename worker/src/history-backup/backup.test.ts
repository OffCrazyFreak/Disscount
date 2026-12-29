import { withClient } from "../db/with-client.js";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createMemoryStore } from "../../test/memory-store.js";
import { startPricesDatabase } from "../../test/postgres.js";
import { resumeBackfill } from "../backfill/resume.js";
import { tryHistoryBackupLock } from "../db/run-lock.js";

import { backupDates, backupHistory } from "./backup.js";
import { fetchHistoryBackup, missingChains } from "./fetch.js";

let container: StartedPostgreSqlContainer;
let pool: pg.Pool;
let dir: string;

beforeAll(async () => {
  ({ container, pool } = await startPricesDatabase());
  dir = await mkdtemp(join(tmpdir(), "worker-history-backup-"));
}, 120_000);

afterAll(async () => {
  await pool?.end();
  await container?.stop();
}, 60_000);

async function addHistory() {
  await pool.query(`
    INSERT INTO prices.chain (code, first_seen) VALUES ('alpha', date '2026-11-20');
    INSERT INTO prices.product (key) VALUES ('3850000000001');
    INSERT INTO prices.chain_product (chain_id, code, product_id, first_seen)
      SELECT c.id, 'P1', p.id, date '2026-11-20' FROM prices.chain c, prices.product p;
    INSERT INTO prices.chain_price_history (chain_product_id, data_date, avg_cents, min_cents, max_cents, stores)
      SELECT id, date '2026-11-20', 140, 130, 150, 2 FROM prices.chain_product;
    INSERT INTO prices.chain_day (chain_id, data_date, archive_updated, price_rows, stores, partial)
      SELECT id, date '2026-11-20', timestamptz '2026-11-20T10:07:00Z', 10, 2, false FROM prices.chain`);
}

describe("the price history backup", { timeout: 60_000 }, () => {
  it("copies the history weekly, keeps four copies and gives the newest back", async () => {
    const store = createMemoryStore();

    await expect(backupHistory(pool, store, dir, "2026-12-01")).resolves.toBe(
      "empty",
    );

    await addHistory();

    await expect(backupHistory(pool, store, dir, "2026-12-01")).resolves.toBe(
      "made",
    );
    await expect(backupHistory(pool, store, dir, "2026-12-07")).resolves.toBe(
      "recent",
    );

    for (const day of [
      "2026-12-08",
      "2026-12-15",
      "2026-12-22",
      "2026-12-29",
    ]) {
      await backupHistory(pool, store, dir, day);
    }

    await expect(backupDates(store)).resolves.toEqual([
      "2026-12-08",
      "2026-12-15",
      "2026-12-22",
      "2026-12-29",
    ]);

    const lock = await tryHistoryBackupLock(pool);
    await expect(backupHistory(pool, store, dir, "2027-01-05")).resolves.toBe(
      "running",
    );
    await lock!.release();

    // A half copy goes, and a database holding a fraction of the history may not replace a good copy.
    store.sizes.set(
      "history-backup/v1/2026-12-30/chain-price-history.csv.gz",
      1,
    );
    store.sizes.delete("history-backup/v1/2026-12-29/rows-1");
    store.sizes.set("history-backup/v1/2026-12-29/rows-1000", 0);
    await expect(backupHistory(pool, store, dir, "2027-01-05")).rejects.toThrow(
      "shrank",
    );
    expect(
      store.sizes.has(
        "history-backup/v1/2026-12-30/chain-price-history.csv.gz",
      ),
    ).toBe(false);

    await pool.query("DELETE FROM prices.chain_price_history");
    await expect(backupHistory(pool, store, dir, "2027-01-05")).rejects.toThrow(
      "empty",
    );

    await expect(fetchHistoryBackup(store, dir)).resolves.toBe("2026-12-29");
    await expect(
      readFile(join(dir, "history", "chain-price-history.csv"), "utf8"),
    ).resolves.toBe(
      "chain,code,key,data_date,avg_cents,min_cents,max_cents,stores\n" +
        "alpha,P1,3850000000001,2026-11-20,140,130,150,2\n",
    );
    await expect(
      readFile(join(dir, "history", "chain-day.csv"), "utf8"),
    ).resolves.toContain("alpha,2026-11-20");

    // A second fetch into the same folder could mix two days.
    await expect(fetchHistoryBackup(store, dir)).rejects.toThrow("EEXIST");

    await expect(missingChains(pool, dir)).resolves.toEqual([]);
    // A replacement database has one live import before the restore and no historical day files.
    await pool.query(`
      UPDATE prices.chain_day SET data_date = date '2026-12-01';
      INSERT INTO prices.archive_version (data_date, updated, size, imported_at, chains)
        VALUES ('2026-12-01', now(), 1, now(), '[]');
      INSERT INTO prices.chain_price_history (chain_product_id, data_date, avg_cents, min_cents, max_cents, stores)
        SELECT id, date '2026-12-01', 160, 160, 160, 1 FROM prices.chain_product`);
    await withClient(pool, async (loader) => {
      await expect(
        resumeBackfill(loader, dir, store, ["endpoint", "bucket"]),
      ).resolves.toEqual({ files: 0, bytes: 0 });
      expect(
        (
          await loader.query(
            "SELECT avg_cents FROM prices.chain_price_history WHERE data_date = '2026-11-20'",
          )
        ).rows,
      ).toEqual([{ avg_cents: 140 }]);
    });
    await pool.query("UPDATE prices.chain SET code = 'beta'");
    await expect(missingChains(pool, dir)).resolves.toEqual(["alpha"]);
  });
});
