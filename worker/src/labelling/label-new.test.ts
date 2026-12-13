import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { startPricesDatabase } from "../../test/postgres.js";
import { syncTaxonomy } from "../catalogue/taxonomy.js";

import { DecisionsStopped } from "./decision1.js";
import { labelNewProducts } from "./label-new.js";
import { loadTypeModel, TYPE_MODEL_VERSION } from "./model.js";
import { unsureProducts, unsureTsv } from "./unsure.js";

const TODAY = "2026-12-14";

let container: StartedPostgreSqlContainer;
let pool: pg.Pool;
const model = loadTypeModel();

beforeAll(async () => {
  ({ container, pool } = await startPricesDatabase());

  const client = await pool.connect();

  try {
    await syncTaxonomy(client);
  } finally {
    client.release();
  }
}, 120_000);

afterAll(async () => {
  await pool?.end();
  await container?.stop();
}, 60_000);

beforeEach(async () => {
  await pool.query(
    "TRUNCATE catalogue.product_label, prices.chain_product, prices.product, prices.chain CASCADE",
  );
  await pool.query(`
    INSERT INTO prices.chain (id, code, first_seen) OVERRIDING SYSTEM VALUE VALUES (1, 'konzum', '2026-01-01'), (2, 'spar', '2026-01-01');
    INSERT INTO prices.product (id, key) OVERRIDING SYSTEM VALUE
    VALUES (1, '3850000000001'), (2, '3850000000002'), (3, '3850000000003');
    INSERT INTO prices.chain_product (chain_id, code, product_id, barcode, name, brand, first_seen) VALUES
      (1, '1', 1, '3850000000001', 'Dukat svježe mlijeko 2,8% m.m. 1 l', 'Dukat', '2026-12-14'),
      (2, '1', 1, '3850000000001', 'MLIJEKO SVJEŽE DUKAT 1L', 'DUKAT', '2026-12-14'),
      (1, '2', 2, '3850000000002', 'Milka čokolada mliječna 100 g', 'Milka', '2026-12-14'),
      (1, '3', 3, '3850000000003', 'Jabuka zlatni delišes 1 kg', null, '2026-12-14');
    INSERT INTO catalogue.product_label (product_key, taxonomy_version, type_id, source, level, model, labelled_on)
    VALUES ('3850000000003', '2', 'apples', 'haiku', 3, 'claude-haiku-5-5', '2026-12-11');
  `);
});

async function labels() {
  const result = await pool.query<{ row: string }>(
    "SELECT concat_ws(' ', product_key, source, model) AS row FROM catalogue.product_label ORDER BY product_key",
  );

  return result.rows.map(({ row }) => row);
}

function firstGuess(names: string[]) {
  return model.guess(
    { names, brand: null, chainCategories: [], chains: "konzum" },
    1,
  )[0]!.type;
}

describe("labelling new products", { timeout: 120_000 }, () => {
  it("keeps a pair only where Decision 1 agrees with our first guess at 0.8 or more, and leaves labelled products alone", async () => {
    const asked: string[] = [];
    const result = await labelNewProducts(pool, TODAY, {
      geminiKey: "test-key",
      loadModel: () => model,
      decide: async (_key, row, candidates) => {
        asked.push(row.names[0]!);

        return row.names.some((name) => name.includes("Milka"))
          ? { type: candidates[1]!, confidence: 0.95 }
          : { type: candidates[0]!, confidence: 0.9 };
      },
    });

    expect(result).toEqual({ local: 1, pair: 1, waiting: 0 });
    expect(asked).toHaveLength(2);
    expect(await labels()).toEqual([
      `3850000000001 pair gemini-decision-1 ${TYPE_MODEL_VERSION}`,
      `3850000000002 local ${TYPE_MODEL_VERSION}`,
      "3850000000003 haiku claude-haiku-5-5",
    ]);
  });

  it("keeps our model's guess when Decision 1 stops or no key is set", async () => {
    const stopped = await labelNewProducts(pool, TODAY, {
      geminiKey: "test-key",
      loadModel: () => model,
      decide: async () => {
        throw new DecisionsStopped(
          "Decision 1 answered HTTP 429: quota_exceeded",
        );
      },
    });

    expect(stopped).toEqual({ local: 2, pair: 0, waiting: 0 });

    await pool.query(
      "DELETE FROM catalogue.product_label WHERE source = 'local'",
    );

    const keyless = await labelNewProducts(pool, TODAY, {
      geminiKey: null,
      loadModel: () => model,
      decide: async () => {
        throw new Error("must not be asked without a key");
      },
    });

    expect(keyless).toEqual({ local: 2, pair: 0, waiting: 0 });
  });

  it("stores the type and probability of our first guess", async () => {
    await labelNewProducts(pool, TODAY, {
      geminiKey: null,
      loadModel: () => model,
    });

    const stored = await pool.query<{ type_id: string; probability: number }>(
      "SELECT type_id, probability FROM catalogue.product_label WHERE product_key = '3850000000002'",
    );

    expect(stored.rows[0]!.type_id).toBe(
      firstGuess(["Milka čokolada mliječna 100 g"]),
    );
    expect(stored.rows[0]!.probability).toBeGreaterThan(0);
  });

  it("labels at most 5,000 products a day", async () => {
    await pool.query(
      `INSERT INTO catalogue.product_label (product_key, taxonomy_version, type_id, source, probability, model, labelled_on)
       SELECT 'earlier-' || n, '2', 'apples', 'local', 0.5, $1, $2 FROM generate_series(1, 4999) AS n`,
      [TYPE_MODEL_VERSION, TODAY],
    );

    const result = await labelNewProducts(pool, TODAY, {
      geminiKey: null,
      loadModel: () => model,
    });

    expect(result).toEqual({ local: 1, pair: 0, waiting: 0 });
    // Sold in two chains, so it goes first.
    expect(await labels()).toContain(
      `3850000000001 local ${TYPE_MODEL_VERSION}`,
    );
  });

  it("leaves products for the next import once the ten minutes for Decision 1 are used", async () => {
    let clock = 0;
    const result = await labelNewProducts(pool, TODAY, {
      geminiKey: "test-key",
      loadModel: () => model,
      now: () => clock,
      decide: async (_key, _row, candidates) => {
        clock += 11 * 60_000;

        return { type: candidates[0]!, confidence: 0.9 };
      },
    });

    expect(result.pair + result.waiting).toBe(2);
    expect(result.waiting).toBeGreaterThan(0);
    expect(
      (await labels()).filter((row) => row.includes(TYPE_MODEL_VERSION)),
    ).toHaveLength(result.pair);
  });

  it("exports only unchecked guesses, products in more chains first", async () => {
    await labelNewProducts(pool, TODAY, {
      geminiKey: null,
      loadModel: () => model,
    });

    const client = await pool.connect();

    try {
      const rows = await unsureProducts(client, null);

      expect(rows.map((row) => row.key)).toEqual([
        "3850000000001",
        "3850000000002",
      ]);
      expect(unsureTsv(rows).split("\n")[1]).toMatch(
        /^3850000000001\t[a-z-]+\t0\.\d+\t2\tDukat svježe mlijeko 2,8% m\.m\. 1 l \| MLIJEKO SVJEŽE DUKAT 1L\tDUKAT\t\tkonzum,spar$/,
      );
      expect(await unsureProducts(client, 1)).toHaveLength(1);
    } finally {
      client.release();
    }
  });
});
