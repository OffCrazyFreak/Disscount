import { withClient } from "../db/with-client.js";
import { mkdir, mkdtemp, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { fixtureArchive } from "../../test/archive.js";
import { createMemoryStore } from "../../test/memory-store.js";
import { startPricesDatabase } from "../../test/postgres.js";
import { archiveVersion, runDeps } from "../../test/run-deps.js";
import { STORAGE_LIMIT_BYTES } from "../storage/r2.js";
import { runOnce } from "../run.js";

import { loadBackfill } from "./load.js";
import { resumeBackfill, uploadPlan } from "./resume.js";

let container: StartedPostgreSqlContainer;
let pool: pg.Pool;
let dir: string;

beforeAll(async () => {
  ({ container, pool } = await startPricesDatabase());
  dir = await mkdtemp(join(tmpdir(), "worker-backfill-"));
}, 120_000);

afterAll(async () => {
  await pool?.end();
  await container?.stop();
}, 60_000);

async function history() {
  const result = await pool.query<{ row: string }>(`
    SELECT concat_ws(' ', to_char(h.data_date, 'MM-DD'), c.code, p.key, CASE WHEN c.replaced_on IS NULL THEN 'current' ELSE 'retired' END,
                     coalesce(h.avg_cents::text, '-'), h.stores) AS row
    FROM prices.chain_price_history h JOIN prices.chain_product c ON c.id = h.chain_product_id
    JOIN prices.product p ON p.id = c.product_id ORDER BY 1`);

  return result.rows.map(({ row }) => row);
}

async function writeBackfill() {
  await mkdir(join(dir, "history"), { recursive: true });
  await writeFile(
    join(dir, "history", "chain-price-history.csv"),
    "chain,code,key,data_date,avg_cents,min_cents,max_cents,stores\n" +
      "alpha,P1,3850000000001,2026-11-20,140,140,140,1\nalpha,P1,3850000000001,2026-11-25,,,,0\n" +
      "alpha,P1,3850000000001,2026-12-01,999,999,999,1\nalpha,GONE,alpha:GONE,2026-11-20,50,50,50,1\n" +
      "alpha,P1,3850000000099,2026-11-10,120,120,120,1\n",
  );
  await writeFile(
    join(dir, "history", "chain-day.csv"),
    "chain,data_date,archive_updated,price_rows,stores,partial\n" +
      "alpha,2026-11-20,2026-11-20T10:07:00Z,10,2,false\nalpha,2026-11-25,2026-11-25T10:07:00Z,3,1,true\n" +
      "alpha,2026-12-01,2026-12-01T10:07:00Z,10,2,true\n",
  );

  for (const day of ["2026-11-20", "2026-12-01"]) {
    await mkdir(join(dir, "r2", "changes", "v1", day), { recursive: true });
    await writeFile(join(dir, "r2", "changes", "v1", day, "a.parquet"), "x");
  }
}

describe("loading a history backfill", { timeout: 60_000 }, () => {
  it("adds the rows before the first live day once, and the day files before the first import", async () => {
    await writeBackfill();

    await withClient(pool, async (client) => {
      await expect(
        loadBackfill(client, join(dir, "history"), "empty"),
      ).rejects.toThrow("no history of its own yet");
    });

    await runOnce(
      runDeps({
        pool,
        workDir: await mkdtemp(join(tmpdir(), "worker-backfill-work-")),
        today: "2026-12-01",
        archives: [archiveVersion("2026-12-01")],
        zip: await fixtureArchive("day1"),
      }),
    );

    const late = join(dir, "late");

    await mkdir(late, { recursive: true });
    await writeFile(
      join(late, "chain-price-history.csv"),
      "chain,code,key,data_date,avg_cents,min_cents,max_cents,stores\nalpha,P1,3850000000001,2026-12-01,140,140,140,1\n",
    );
    await writeFile(
      join(late, "chain-day.csv"),
      "chain,data_date,archive_updated,price_rows,stores,partial\nalpha,2026-12-01,2026-12-01T10:07:00Z,10,2,false\n",
    );

    await withClient(pool, async (loader) => {
      await expect(loadBackfill(loader, late, "late")).rejects.toThrow(
        "no day before",
      );
      await writeFile(
        join(late, "chain-day.csv"),
        "chain,data_date,archive_updated,price_rows,stores,partial\nmissing,2026-11-01,2026-11-01T10:07:00Z,10,2,false\n",
      );
      await expect(loadBackfill(loader, late, "unknown")).rejects.toThrow(
        "known chain",
      );
      await writeFile(
        join(dir, "r2", "changes", "v1", "2026-11-20", "b.parquet"),
        "y",
      );
      const { fingerprint } = await uploadPlan(loader, dir, [
        "endpoint",
        "bucket",
      ]);
      expect(
        await loadBackfill(loader, join(dir, "history"), fingerprint),
      ).toEqual({
        before: "2026-12-01",
        products: 2,
        chainProducts: 2,
        history: 4,
        unknownChains: 0,
        ended: 2,
        days: 2,
      });
      await expect(
        loadBackfill(loader, join(dir, "history"), fingerprint),
      ).rejects.toThrow("already loaded");
    });

    // P1's older barcode gets a retired row of its own, so its history never lands on today's barcode.
    expect(await history()).toEqual([
      "11-10 P1 3850000000099 retired 120 1",
      "11-20 GONE alpha:GONE retired 50 1",
      "11-20 P1 3850000000001 current 140 1",
      "11-25 P1 3850000000001 current - 0",
      "12-01 GONE alpha:GONE retired - 0",
      "12-01 P1 3850000000001 current 125 3",
      "12-01 P1 3850000000099 retired - 0",
      "12-01 P2 alpha:P2 current 99 1",
    ]);

    const partial = await pool.query(
      "SELECT to_char(data_date, 'MM-DD') AS day, partial FROM prices.chain_day ORDER BY 1",
    );
    expect(partial.rows.map((row) => `${row.day} ${row.partial}`)).toEqual([
      "11-20 false",
      "11-25 true",
      "12-01 false",
      "12-01 true",
    ]);

    const store = createMemoryStore();
    const put = store.putFile;
    const attempts: string[] = [];
    store.putFile = async (key, path, type) => {
      attempts.push(key);
      if (attempts.length === 2) throw new Error("upload interrupted");
      return put(key, path, type);
    };
    await withClient(pool, async (retry) => {
      function resume() {
        return resumeBackfill(retry, dir, store, ["endpoint", "bucket"]);
      }
      const first = "changes/v1/2026-11-20/a.parquet";
      const second = "changes/v1/2026-11-20/b.parquet";
      const abandoned = join(dir, ".history-load-aBC123");
      await mkdir(abandoned);
      await writeFile(join(abandoned, ".pingai-history-copy"), "");
      await expect(resume()).rejects.toThrow("upload interrupted");
      expect(await readdir(dir)).toContain(".history-load-aBC123");
      expect([...store.sizes.keys()]).toEqual([first]);
      await expect(
        resumeBackfill(retry, dir, store, ["endpoint", "other"]),
      ).rejects.toThrow("original history folder");
      await writeFile(join(dir, "r2", second), "z");
      await expect(resume()).rejects.toThrow("original history folder");
      await writeFile(join(dir, "r2", second), "y");
      expect(await resume()).toEqual({ files: 1, bytes: 1 });
      expect(attempts).toEqual([first, second, second]);
      expect([...store.sizes.keys()]).toEqual([first, second]);
      await retry.query("UPDATE prices.history_upload SET completed_at = NULL");
      store.files.set(first, Buffer.from("z"));
      expect(await resume()).toEqual({ files: 1, bytes: 1 });
      expect(store.files.get(first)?.toString()).toBe("x");
      await retry.query("UPDATE prices.history_upload SET completed_at = NULL");
      store.sizes.set("unrelated", STORAGE_LIMIT_BYTES);
      expect(await resume()).toEqual({ files: 0, bytes: 0 });
      await expect(resume()).rejects.toThrow("already loaded");
    });
  });
});
