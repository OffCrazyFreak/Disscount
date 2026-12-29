import { appendFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import type pg from "pg";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { groupPrices } from "../../../../test/group-prices.js";
import { startPricesDatabase } from "../../../../test/postgres.js";
import { refreshSearch } from "../../../search/rebuild.js";
import { exportNames } from "../release/export-names.js";
import {
  publishNames,
  readRelease,
  shownNames,
  unpublishNames,
} from "../release/publish-names.js";

import { KeyRefused } from "./gemini.js";
import { waitForRunLock } from "../../../db/run-lock.js";
import { cleanNewNames } from "./clean-new-names.js";
import {
  blockNight,
  countRequest,
  hasReleaseLoad,
  isSearchBehind,
  readNight,
  saveNames,
} from "./night.js";

let container: StartedPostgreSqlContainer;
let pool: pg.Pool;

beforeAll(async () => {
  ({ container, pool } = await startPricesDatabase());
  await pool.query(`
    INSERT INTO prices.chain (code, first_seen) VALUES ('konzum', '2026-12-01');
    INSERT INTO prices.store (chain_id, code, first_seen) SELECT id, '1', '2026-12-01' FROM prices.chain;
    INSERT INTO prices.product (key) VALUES ('P1'), ('P2');
    INSERT INTO prices.chain_product (chain_id, code, product_id, barcode, name, brand, first_seen)
    SELECT c.id, p.key, p.id, p.key,
           CASE p.key WHEN 'P1' THEN 'JOG.VOC.JAGODA DUKAT' ELSE 'MLIJEKO DUKAT' END, 'DUKAT', '2026-12-29'
    FROM prices.product p CROSS JOIN prices.chain c;
    INSERT INTO prices.current_price (chain_product_id, store_id, price_cents, changed_on)
    SELECT cp.id, s.id, 100, '2026-12-29' FROM prices.chain_product cp JOIN prices.store s USING (chain_id)`);
  await groupPrices(pool);
  await refreshSearch(pool);
}, 120_000);

afterAll(async () => {
  await pool?.end();
  await container?.stop();
}, 60_000);

const shown = async () =>
  (
    await pool.query<{ line: string }>(
      "SELECT key || ' ' || name || ' ' || coalesce(brand, '-') AS line FROM prices.search_product ORDER BY key",
    )
  ).rows.map(({ line }) => line);

const inStoreWords = [
  "P1 JOG.VOC.JAGODA DUKAT DUKAT",
  "P2 MLIJEKO DUKAT DUKAT",
];

// P1 passes every check; P2 states a number the store never wrote, so it is held.
const ask = vi.fn(async () =>
  [
    '[100001, "Dukat", "Voćni jogurt jagoda", "", 1, 3]',
    '[100002, "Dukat", "Mlijeko 3,2 %", "", 1, 3]',
  ].join("\n"),
);

it(
  "names new products once, keeps held ones in store words and survives a reload",
  { timeout: 120_000 },
  async () => {
    const down = vi.fn(async () => {
      throw new Error("busy");
    });

    expect(
      await cleanNewNames(pool, "2026-12-29", { geminiKey: "k", ask: down }),
    ).toMatchObject({ outcome: "retry" });
    await expect(
      cleanNewNames(pool, "2026-12-29", {
        geminiKey: "k",
        ask: async () => {
          throw new KeyRefused("billed");
        },
      }),
    ).rejects.toThrow("billed");
    expect(
      await cleanNewNames(pool, "2026-12-29", { geminiKey: "k", ask }),
    ).toMatchObject({ outcome: "failed" });
    expect(ask).not.toHaveBeenCalled();
    await pool.query("UPDATE catalogue.name_night SET requests = 0");

    expect(
      await cleanNewNames(pool, "2026-12-29", { geminiKey: "k", ask }),
    ).toEqual({ outcome: "saved", passed: 1, held: 1 });
    expect(await isSearchBehind(pool)).toBe(true);
    await refreshSearch(pool);
    expect(await isSearchBehind(pool)).toBe(false);

    // No loaded name carries the brand yet, so the store's own stays.
    const cleaned = ["P1 Voćni jogurt jagoda DUKAT", "P2 MLIJEKO DUKAT DUKAT"];
    expect(await shown()).toEqual(cleaned);
    expect(
      await cleanNewNames(pool, "2026-12-30", { geminiKey: "k", ask }),
    ).toEqual({ outcome: "idle", passed: 0, held: 0 });

    const dir = await mkdtemp(join(tmpdir(), "name-release-"));
    const file = join(dir, "names.jsonl");
    const client = await pool.connect();

    try {
      const exported = await exportNames(client, file);
      expect(exported).toMatchObject({ names: 1, brands: 0 });
      await expect(readRelease(file, "0".repeat(64))).rejects.toThrow(
        "differs",
      );
      const release = await readRelease(file, exported.sha256);

      await pool.query("DELETE FROM catalogue.published_name");
      await refreshSearch(pool);
      expect(await shown()).toEqual(inStoreWords);

      release.brands.push({
        labelledBrand: "DUKAT",
        label: "Dukat",
        onlyInTitle: false,
      });
      await publishNames(client, "release-1", release);
      await publishNames(client, "release-2", release);
      await refreshSearch(pool);
      // The second load stored nothing new, and its names still count as shown.
      expect(await shownNames(client, release)).toBe(1);
      expect(await shown()).toEqual([
        "P1 Voćni jogurt jagoda Dukat",
        "P2 MLIJEKO DUKAT Dukat",
      ]);
      expect(await hasReleaseLoad(pool)).toBe(true);
      await expect(unpublishNames(client, "release-2")).rejects.toThrow(
        "Nothing",
      );
      await unpublishNames(client, "release-1");
      await refreshSearch(pool);
      expect(await shown()).toEqual(inStoreWords);

      await appendFile(file, "\n");
      await client.query("BEGIN");
      await expect(publishNames(client, "release-3", release)).rejects.toThrow(
        "differs",
      );
      await client.query("ROLLBACK");
    } finally {
      client.release();
      await rm(dir, { recursive: true, force: true });
    }
  },
);

it("shows nothing of a morning that passes too few", async () => {
  await pool.query(`
    INSERT INTO catalogue.name_night (day, passed) VALUES ('2027-01-02', 2);
    INSERT INTO catalogue.published_name
      (load_id, product_key, source_hash, original_name, name, model)
    VALUES ('nightly-2027-01-02', 'X', repeat('a', 64), 'X', 'Y', 'test');
    UPDATE catalogue.name_night SET held = 400 WHERE day = '2027-01-02';
    DELETE FROM catalogue.published_name WHERE load_id NOT LIKE 'nightly-%';
    UPDATE prices.chain_product SET quantity = '2'`);

  expect(
    await cleanNewNames(pool, "2027-01-02", { geminiKey: "k", ask }),
  ).toMatchObject({ outcome: "blocked", removed: 2 });
  const saved = await pool.query(
    "SELECT 1 FROM catalogue.published_name WHERE load_id = 'nightly-2027-01-02'",
  );
  expect(saved.rowCount).toBe(0);

  // A run that lost its lock may not bring names back into the blocked day.
  await saveNames(pool, "2027-01-02", [
    {
      product: {
        key: "P1",
        source_hash: "a".repeat(64),
        original_name: "X",
        original_brand: null,
        rule_size: "",
        variants: [],
      },
      model: "test",
      verdict: { held: null, name: "Late", brand: null },
    },
  ]);
  expect(
    (
      await pool.query(
        "SELECT FROM catalogue.published_name WHERE load_id = 'nightly-2027-01-02'",
      )
    ).rowCount,
  ).toBe(0);
});

function passing(key: string) {
  return {
    product: {
      key,
      source_hash: "a".repeat(64),
      original_name: "X",
      original_brand: null,
      rule_size: "",
      variants: [],
    },
    model: "test",
    verdict: { held: null, name: "Waiting", brand: null },
  };
}

it("hides a save that was still waiting when the day got blocked", async () => {
  const day = "2027-01-03";
  const pause = () => new Promise((resolve) => setTimeout(resolve, 200));

  await countRequest(pool, day);
  const lock = await waitForRunLock(pool);
  let done = 0;

  // Both queue behind the import lock, the save first.
  const saving = saveNames(pool, day, [passing("P1")]).then(() => done++);
  await pause();
  const blocking = blockNight(pool, day).then(() => done++);
  await pause();
  expect(done).toBe(0);

  await lock.release();
  await Promise.all([saving, blocking]);

  const left = await pool.query(
    "SELECT FROM catalogue.published_name WHERE load_id = $1",
    [`nightly-${day}`],
  );
  expect(left.rowCount).toBe(0);
  expect(await readNight(pool, day)).toMatchObject({
    passed: 1,
    blocked: true,
  });
});
