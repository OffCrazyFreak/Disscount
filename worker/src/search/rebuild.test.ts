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
    SELECT concat_ws(' | ', key, name, coalesce(type_id, '-'), coalesce(aisle_id, '-'), cardinality(chain_ids),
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
      "3850000000001 | MLIJEKO | bread | bakery | 1 | 99 | 'kruh':1,5,6,10 'mlijeko':3,8 'x':2,7 'y':4,9",
    ]);

    const words = await pool.query<{ word: string }>(
      "SELECT word FROM prices.search_word ORDER BY word",
    );

    expect(words.rows.map(({ word }) => word)).toContain("mlijeko");
  });
});
