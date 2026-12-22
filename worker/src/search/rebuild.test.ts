import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import type pg from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { fixtureArchive } from "../../test/archive.js";
import { createMemoryStore } from "../../test/memory-store.js";
import { startPricesDatabase } from "../../test/postgres.js";
import { archiveVersion, runDeps } from "../../test/run-deps.js";
import { runOnce } from "../run.js";
import { refreshSearch } from "./rebuild.js";

let container: StartedPostgreSqlContainer;
let pool: pg.Pool;
let workDir: string;

beforeAll(async () => {
  ({ container, pool } = await startPricesDatabase());
  workDir = await mkdtemp(join(tmpdir(), "worker-search-"));
}, 120_000);

afterAll(async () => {
  await pool?.end();
  await container?.stop();
}, 60_000);

afterEach(async () => {
  await rm(workDir, { recursive: true, force: true });
});

async function rows() {
  const result = await pool.query<{ row: string }>(`
    SELECT concat_ws(' | ', key, name, coalesce(type_id, '-'), coalesce(aisle_id, '-'), type_sure, cardinality(chain_ids),
                     min_cents, document::text) AS row
    FROM prices.search_product ORDER BY key`);

  return result.rows.map(({ row }) => row);
}

describe("the search table", { timeout: 120_000 }, () => {
  it("holds each priced product once, under its main key, with its type, after an import", async () => {
    await pool.query(`
      INSERT INTO catalogue.product_label (product_key, taxonomy_version, type_id, source, model, labelled_on)
      VALUES ('3850000000001', '2', 'bread', 'haiku', 'test', '2026-12-11');
      INSERT INTO catalogue.product_link (member_key, product_key, method, from_day)
      VALUES ('alpha:P2', '3850000000001', 'owner', '2026-12-12');
    `);

    await runOnce(
      runDeps({
        pool,
        workDir,
        today: "2026-12-01",
        archives: [archiveVersion("2026-12-01")],
        zip: await fixtureArchive("day1"),
        store: createMemoryStore(),
      }),
    );

    const searched = await rows();

    // The linked milk joins the bread's row, whose label gives the type and aisle.
    expect(searched).toEqual([
      "3850000000001 | Mlijeko | bread | bakery | t | 1 | 99 | 'kruh':1,5,6,10 'mlijeko':3,8 'x':2,7 'y':4,9",
    ]);

    const words = await pool.query<{ word: string }>(
      "SELECT word FROM prices.search_word ORDER BY word",
    );

    expect(words.rows.map(({ word }) => word)).toContain("mlijeko");
  });

  it("lists a local model's guess on its category page only when at least 70% sure", async () => {
    async function sureAt(probability: number) {
      await pool.query(
        `UPDATE catalogue.product_label SET source = 'local', probability = $1 WHERE product_key = '3850000000001'`,
        [probability],
      );
      await refreshSearch(pool);

      const result = await pool.query<{ type_sure: boolean }>(
        "SELECT type_sure FROM prices.search_product WHERE key = '3850000000001'",
      );

      return result.rows[0]?.type_sure;
    }

    expect(await sureAt(0.69)).toBe(false);
    expect(await sureAt(0.7)).toBe(true);
  });

  it("prices a unit as the card does, the lowest price over the shown size, whatever one chain's own size", async () => {
    await pool.query(`
      UPDATE prices.chain_product cp SET size_amount = s.amount, size_unit = 'l'
      FROM prices.product p, (VALUES ('3850000000001', 1), ('alpha:P2', 5)) AS s(key, amount)
      WHERE p.id = cp.product_id AND p.key = s.key`);
    await refreshSearch(pool);

    const result = await pool.query<{ row: string }>(`
      SELECT concat_ws(' ', size_amount::float8, size_unit, min_cents, min_unit_cents) AS row
      FROM prices.search_product WHERE key = '3850000000001'`);

    expect(result.rows.map(({ row }) => row)).toEqual(["1 l 99 99"]);
  });
});
