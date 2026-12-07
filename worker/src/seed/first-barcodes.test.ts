import { copyFile, mkdtemp, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { fixtureArchive } from "../../test/archive.js";
import { createMemoryStore } from "../../test/memory-store.js";
import { startPricesDatabase } from "../../test/postgres.js";
import { serveFiles } from "../../test/range-server.js";
import type { ArchiveVersion } from "../archive/list.js";
import { runOnce } from "../run.js";

import { applyFirstBarcodes } from "./apply-first-barcodes.js";
import { openReplay, replayProducts } from "./replay-products.js";

let container: StartedPostgreSqlContainer;
let pool: pg.Pool;

beforeAll(async () => {
  ({ container, pool } = await startPricesDatabase());
}, 120_000);

afterAll(async () => {
  await pool?.end();
  await container?.stop();
}, 60_000);

async function importDay(date: string, zip: string, workDir: string) {
  const version: ArchiveVersion = {
    date,
    url: `https://example.test/${date}.zip`,
    size: 1,
    updated: `${date}T11:07:00+01:00`,
  };

  return runOnce({
    store: createMemoryStore(),
    pool,
    workDir,
    now: () => new Date(`${date}T10:30:00Z`),
    fetchArchiveList: async () => [version],
    downloadArchive: async (_, path) => {
      await copyFile(zip, path);
      return { path, etag: null };
    },
  });
}

// alpha's P1 had another barcode last month, P2 one too long to be a key, and P3 was sold then but not now.
function olderProducts(dir: string) {
  return writeFile(
    join(dir, "alpha", "products.csv"),
    `product_id,barcode,name,brand,category,unit,quantity\nP1,3850000000009,KRUH STARI,X,,kom,1\nP2,${"3".repeat(60)},MLIJEKO,Y,,l,1\nP3,3850000000016,SOK,Z,,l,1\n`,
  );
}

async function keys() {
  const { rows } = await pool.query<{ row: string }>(`
    SELECT concat_ws(' ', c.code, p.key, to_char(c.first_seen, 'MM-DD')) AS row
    FROM prices.chain_product c JOIN prices.product p ON p.id = c.product_id ORDER BY 1`);

  return rows.map(({ row }) => row);
}

describe("replaying the barcodes of older archives", () => {
  it("links each chain product to its first barcode, as cijene.dev does, and keeps the link afterwards", async () => {
    const workDir = await mkdtemp(join(tmpdir(), "worker-replay-"));
    const zip = await fixtureArchive("day1", olderProducts);
    const server = await serveFiles({ "/2026-11-01.zip": zip });
    const archive: ArchiveVersion = {
      date: "2026-11-01",
      url: server.url("/2026-11-01.zip"),
      size: (await stat(zip)).size,
      updated: "2026-11-01T20:07:00+01:00",
    };

    await importDay("2026-12-01", await fixtureArchive("day1"), workDir);

    const replay = await openReplay(join(workDir, "replay"));
    const client = await pool.connect();

    try {
      await replayProducts(replay.duck, join(workDir, "replay"), [archive]);
      expect(
        await applyFirstBarcodes(client, replay.duck, join(workDir, "replay")),
      ).toEqual({
        chains: 0,
        chainDates: 1,
        keys: 2,
        relinked: 1,
        added: 1,
        orphans: 1,
      });

      // A second run resumes past the replayed day and changes nothing.
      await replayProducts(replay.duck, join(workDir, "replay"), [archive]);
      expect(
        (await applyFirstBarcodes(client, replay.duck, join(workDir, "replay")))
          .relinked,
      ).toBe(0);
    } finally {
      client.release();
      replay.close();
      await server.close();
    }

    expect(await keys()).toEqual([
      "P1 3850000000009 11-01",
      "P2 alpha:P2 12-01",
      "P3 3850000000016 11-01",
    ]);

    // The daily import keeps the replayed link and first name although today's file lists others.
    await importDay("2026-12-02", await fixtureArchive("day2"), workDir);
    expect(await keys()).toContain("P1 3850000000009 11-01");

    const names = await pool.query(
      "SELECT name FROM prices.chain_product WHERE code = 'P1'",
    );
    expect(names.rows[0].name).toBe("KRUH STARI");

    const prices = await pool.query(`
      SELECT count(*)::int AS n FROM prices.current_price cp
      JOIN prices.chain_product c ON c.id = cp.chain_product_id
      JOIN prices.product p ON p.id = c.product_id WHERE p.key = '3850000000009'`);
    expect(prices.rows[0].n).toBeGreaterThan(0);
  }, 30_000);
});
