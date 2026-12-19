import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { fixtureArchive } from "../../test/archive.js";
import { createMemoryStore } from "../../test/memory-store.js";
import { startPricesDatabase } from "../../test/postgres.js";
import { archiveVersion, runDeps } from "../../test/run-deps.js";
import { runOnce } from "../run.js";
import { publishCatalogue } from "../catalogue/publish.js";
import { PREVIOUS_TAXONOMY, TAXONOMY } from "../catalogue/taxonomy.js";
import { writeFile } from "node:fs/promises";
import { refreshSearch } from "./rebuild.js";

let container: StartedPostgreSqlContainer;
let pool: pg.Pool;
let workDir: string;

beforeAll(async () => {
  ({ container, pool } = await startPricesDatabase());
  workDir = await mkdtemp(join(tmpdir(), "worker-search-"));
  await pool.query(`
      INSERT INTO catalogue.product_label (product_key, taxonomy_version, type_id, source, model, labelled_on)
      VALUES ('3850000000001', '3', 'bread', 'haiku', 'test', '2026-12-11');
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
}, 120_000);

afterAll(async () => {
  await pool?.end();
  await container?.stop();
}, 60_000);

afterAll(async () => {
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
    const searched = await rows();

    // The linked milk joins the bread's row, whose label gives the type and aisle.
    expect(searched).toEqual([
      "3850000000001 | MLIJEKO | bread | bakery | t | 1 | 99 | 'kruh':1,5,6,10 'mlijeko':3,8 'x':2,7 'y':4,9",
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
  it("keeps the previous search results after a failed switch and restores them on rollback", async () => {
    const client = await pool.connect();
    try {
      const key = "3850000000001";
      const file = join(workDir, "release.jsonl");
      await client.query(
        "INSERT INTO catalogue.product_label(product_key,taxonomy_version,type_id,source,model,labelled_on) VALUES ($1,'2','large-appliances','pair','test','2026-12-11')",
        [key],
      );
      await publishCatalogue(client, PREVIOUS_TAXONOMY);
      const previous = await rows();
      expect(previous[0]).toContain("large-appliances");
      await expect(
        runOnce(
          runDeps({
            pool,
            workDir,
            today: "2026-12-01",
            archives: [],
            zip: await fixtureArchive("day1"),
            store: createMemoryStore(),
          }),
        ),
      ).rejects.toThrow("Publish the matching catalogue");
      await client.query(
        "DELETE FROM catalogue.product_label WHERE taxonomy_version='3'",
      );
      const label = {
        key,
        type: "fridges-freezers",
        taxonomyVersion: "3",
        source: "pair",
        model: "test",
        probability: 0.99,
        level: null,
        labelledOn: "2026-12-16",
      };
      await writeFile(file, JSON.stringify({ ...label, key: "absent" }));
      await expect(publishCatalogue(client, TAXONOMY, file)).rejects.toThrow(
        "lack replacement",
      );
      expect(await rows()).toEqual(previous);
      await writeFile(file, JSON.stringify(label));
      await publishCatalogue(client, TAXONOMY, file);
      expect((await rows())[0]).toContain("fridges-freezers");
      await publishCatalogue(client, PREVIOUS_TAXONOMY);
      expect(await rows()).toEqual(previous);
    } finally {
      client.release();
    }
  });
});
