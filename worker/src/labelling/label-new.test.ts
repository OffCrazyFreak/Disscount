import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { startPricesDatabase } from "../../test/postgres.js";
import { syncTaxonomy } from "../catalogue/taxonomy.js";

import { checkNightlyLabels, type IChecking } from "./check-labels.js";
import {
  DecisionRefused,
  DecisionsStopped,
  type IDecision,
} from "./decision1.js";
import {
  labelNewProducts,
  NIGHTLY_MODEL,
  PAIR_MODEL,
  UNCONFIRMED_MODEL,
} from "./label-new.js";
import { currentGuesses, loadTypeModel } from "./model.js";
import { unsureProducts, unsureTsv } from "./unsure.js";

const TODAY = "2026-12-14";
const MILK = "3850000000001";
const CHOCOLATE = "3850000000002";
const APPLES = "3850000000003";

let container: StartedPostgreSqlContainer;
let pool: pg.Pool;
const model = loadTypeModel();
const loadModel = () => model;

beforeAll(async () => {
  ({ container, pool } = await startPricesDatabase());

  const client = await pool.connect();

  try {
    await syncTaxonomy(client);
    // The worker's test database has only the price migrations; these are the app columns the export may read.
    await client.query(`
      CREATE SCHEMA app;
      CREATE TABLE app.shopping_list (id uuid PRIMARY KEY, deleted_at timestamp);
      CREATE TABLE app.shopping_list_item (id uuid PRIMARY KEY, shopping_list_id uuid, ean text, deleted_at timestamp);
      CREATE TABLE app.watchlist_item (id uuid PRIMARY KEY, product_api_id text, deleted_at timestamp);
    `);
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
    "TRUNCATE catalogue.product_label, prices.chain_product, prices.product, prices.chain, app.shopping_list, app.shopping_list_item, app.watchlist_item CASCADE",
  );
  await pool.query(`
    INSERT INTO prices.chain (id, code, first_seen) OVERRIDING SYSTEM VALUE VALUES (1, 'konzum', '2026-01-01'), (2, 'spar', '2026-01-01');
    INSERT INTO prices.product (id, key) OVERRIDING SYSTEM VALUE VALUES (1, '${MILK}'), (2, '${CHOCOLATE}'), (3, '${APPLES}');
    INSERT INTO prices.chain_product (chain_id, code, product_id, barcode, name, brand, first_seen) VALUES
      (1, '1', 1, '${MILK}', 'Dukat svježe mlijeko 2,8% m.m. 1 l', 'Dukat', '2026-12-14'),
      (2, '1', 1, '${MILK}', 'MLIJEKO SVJEŽE DUKAT 1L', 'Dukat', '2026-12-14'),
      (1, '2', 2, '${CHOCOLATE}', 'Milka čokolada mliječna 100 g', 'Milka', '2026-12-14'),
      (1, '3', 3, '${APPLES}', 'Jabuka zlatni delišes 1 kg', null, '2026-12-14');
    INSERT INTO catalogue.product_label (product_key, taxonomy_version, type_id, source, level, model, labelled_on)
    VALUES ('${APPLES}', '2', 'apples', 'haiku', 3, 'claude-haiku-5-5', '2026-12-11');
  `);
});

async function labels() {
  const result = await pool.query<{ row: string }>(
    "SELECT concat_ws(' | ', product_key, source, model, labelled_on) AS row FROM catalogue.product_label ORDER BY product_key",
  );

  return result.rows.map(({ row }) => row);
}

function checking(
  answer: (names: string[], candidates: string[]) => IDecision,
): IChecking {
  return {
    geminiKey: "test-key",
    loadModel,
    wait: async () => {},
    decide: async (_key, row, candidates) => answer(row.names, candidates),
  };
}

const never = () => ({ type: "", confidence: 0 });

describe("labelling new products", { timeout: 120_000 }, () => {
  it("gives products with no type our model's first guess and leaves labelled products alone", async () => {
    expect(await labelNewProducts(pool, TODAY, loadModel)).toBe(2);

    const stored = await pool.query<{ type_id: string; probability: number }>(
      `SELECT type_id, probability FROM catalogue.product_label WHERE product_key = '${MILK}'`,
    );
    const guess = currentGuesses(
      model,
      {
        names: [
          "Dukat svježe mlijeko 2,8% m.m. 1 l",
          "MLIJEKO SVJEŽE DUKAT 1L",
        ],
        brand: "Dukat",
        chainCategories: [],
        chains: "konzum,spar",
      },
      1,
    )[0]!;

    expect(stored.rows[0]).toEqual({
      type_id: guess.type,
      probability: expect.closeTo(guess.probability, 5),
    });
    expect(await labels()).toEqual([
      `${MILK} | local | ${NIGHTLY_MODEL} | ${TODAY}`,
      `${CHOCOLATE} | local | ${NIGHTLY_MODEL} | ${TODAY}`,
      `${APPLES} | haiku | claude-haiku-5-5 | 2026-12-11`,
    ]);
  });

  it("labels at most 8,000 products a day, products in more chains first", async () => {
    await pool.query(
      `INSERT INTO catalogue.product_label (product_key, taxonomy_version, type_id, source, probability, model, labelled_on)
       SELECT 'earlier-' || n, '2', 'apples', 'pair', 0.9, $1, $2 FROM generate_series(1, 7999) AS n`,
      [PAIR_MODEL, TODAY],
    );

    expect(await labelNewProducts(pool, TODAY, loadModel)).toBe(1);
    expect(await labels()).toContain(
      `${MILK} | local | ${NIGHTLY_MODEL} | ${TODAY}`,
    );
  });
});

describe("checking the nightly guesses", { timeout: 120_000 }, () => {
  beforeEach(async () => {
    await labelNewProducts(pool, "2026-12-13", loadModel);
  });

  it("makes a pair only when Decision 1 picks our first guess at 0.8 or more, and asks each product once", async () => {
    const asked: string[] = [];
    const answer = (names: string[], candidates: string[]) => {
      asked.push(names[0]!);

      return {
        type: candidates[0]!,
        confidence: names[0]!.includes("Milka") ? 0.79 : 0.8,
      };
    };

    expect(await checkNightlyLabels(pool, checking(answer))).toEqual({
      pair: 1,
      unconfirmed: 1,
      left: 0,
    });
    expect(await labels()).toEqual([
      `${MILK} | pair | ${PAIR_MODEL} | 2026-12-13`,
      `${CHOCOLATE} | local | ${UNCONFIRMED_MODEL} | 2026-12-13`,
      `${APPLES} | haiku | claude-haiku-5-5 | 2026-12-11`,
    ]);
    expect(await checkNightlyLabels(pool, checking(answer))).toEqual({
      pair: 0,
      unconfirmed: 0,
      left: 0,
    });
    expect(asked).toHaveLength(2);
  });

  it("keeps a guess unconfirmed when Decision 1 picks another type", async () => {
    await checkNightlyLabels(
      pool,
      checking((_, candidates) => ({ type: candidates[1]!, confidence: 0.95 })),
    );

    expect(
      (await labels()).filter((row) => row.includes(UNCONFIRMED_MODEL)),
    ).toHaveLength(2);
  });

  it("leaves the guesses unchecked when Decision 1 stops, and marks a refused question", async () => {
    const stopped = await checkNightlyLabels(pool, {
      ...checking(never),
      decide: async () => {
        throw new DecisionsStopped(
          "Decision 1 answered HTTP 429: quota_exceeded",
        );
      },
    });

    expect(stopped).toEqual({ pair: 0, unconfirmed: 0, left: 2 });

    const refused = await checkNightlyLabels(pool, {
      ...checking(never),
      decide: async () => {
        throw new DecisionRefused("Decision 1 answered HTTP 400");
      },
    });

    expect(refused).toEqual({ pair: 0, unconfirmed: 2, left: 0 });
  });

  it("leaves a run of refused questions unchecked, since the request is likelier at fault than the products", async () => {
    await pool.query(`
      INSERT INTO prices.product (id, key) OVERRIDING SYSTEM VALUE VALUES (4, '3850000000004');
      INSERT INTO prices.chain_product (chain_id, code, product_id, barcode, name, first_seen)
      VALUES (1, '4', 4, '3850000000004', 'Kruh bijeli 500 g', '2026-12-14');
    `);
    await labelNewProducts(pool, "2026-12-13", loadModel);

    const result = await checkNightlyLabels(pool, {
      ...checking(never),
      decide: async () => {
        throw new DecisionRefused("Decision 1 answered HTTP 400");
      },
    });

    expect(result).toEqual({ pair: 0, unconfirmed: 0, left: 3 });
    expect(
      (await labels()).filter((row) => row.includes(UNCONFIRMED_MODEL)),
    ).toEqual([]);
  });

  it("keeps a product unchecked after a network failure and asks the next one", async () => {
    let calls = 0;
    const result = await checkNightlyLabels(pool, {
      ...checking(never),
      decide: async (_key, _row, candidates) => {
        calls++;

        if (calls === 1) throw new Error("fetch failed");

        return { type: candidates[0]!, confidence: 0.9 };
      },
    });

    expect(result).toEqual({ pair: 1, unconfirmed: 0, left: 1 });
  });

  it("stops after the run's 15 minutes and keeps the rest for the next run", async () => {
    let clock = 0;
    const result = await checkNightlyLabels(pool, {
      ...checking((_, candidates) => {
        clock += 16 * 60_000;

        return { type: candidates[0]!, confidence: 0.9 };
      }),
      now: () => clock,
    });

    expect(result).toEqual({ pair: 1, unconfirmed: 0, left: 1 });
  });

  it("exports only unchecked guesses, products on more lists and watchlists first, then in more chains", async () => {
    const client = await pool.connect();

    try {
      expect(
        (await unsureProducts(client, null)).map((row) => row.key),
      ).toEqual([MILK, CHOCOLATE]);

      await client.query(`
        INSERT INTO app.shopping_list VALUES ('00000000-0000-0000-0000-000000000001', null),
          ('00000000-0000-0000-0000-000000000002', now());
        INSERT INTO app.shopping_list_item VALUES
          ('00000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-000000000001', '${CHOCOLATE}', null),
          ('00000000-0000-0000-0000-000000000012', '00000000-0000-0000-0000-000000000002', '${MILK}', null),
          ('00000000-0000-0000-0000-000000000013', '00000000-0000-0000-0000-000000000001', '${MILK}', now());
        INSERT INTO app.watchlist_item VALUES ('00000000-0000-0000-0000-000000000021', '${CHOCOLATE}', null);
      `);

      const rows = await unsureProducts(client, null);

      expect(rows.map((row) => [row.key, row.lists, row.watchlists])).toEqual([
        [CHOCOLATE, 1, 1],
        [MILK, 0, 0],
      ]);
      expect(unsureTsv(rows).split("\n")[2]).toMatch(
        /^3850000000001\t[a-z-]+\t0\.\d+\t0\t0\t2\tDukat svježe mlijeko 2,8% m\.m\. 1 l \| MLIJEKO SVJEŽE DUKAT 1L\tDukat\t\tkonzum,spar$/,
      );
      expect(await unsureProducts(client, 1)).toHaveLength(1);
    } finally {
      client.release();
    }
  });
});
