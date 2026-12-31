import {
  copyFile,
  mkdir,
  mkdtemp,
  readdir,
  rm,
  utimes,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { DuckDBInstance } from "@duckdb/node-api";
import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { fixtureArchive } from "../test/archive.js";
import { createMemoryStore } from "../test/memory-store.js";
import { startPricesDatabase } from "../test/postgres.js";
import { archiveVersion, runDeps } from "../test/run-deps.js";

import type { ArchiveVersion } from "./archive/list.js";
import { syncTaxonomy } from "./catalogue/taxonomy.js";
import { availabilityDrops } from "./availability-drops.js";
import { tryRunLock, waitForRunLock } from "./db/run-lock.js";
import { NIGHTLY_MODEL, PAIR_MODEL } from "./labelling/label-new.js";
import { STORAGE_LIMIT_BYTES } from "./storage/r2.js";
import { runOnce, type IRunDependencies } from "./run.js";

let container: StartedPostgreSqlContainer;
let pool: pg.Pool;
let workDir: string;

beforeAll(async () => {
  ({ container, pool } = await startPricesDatabase());
}, 120_000);

afterAll(async () => {
  await pool?.end();
  await container?.stop();
}, 60_000);

beforeEach(async () => {
  workDir = await mkdtemp(join(tmpdir(), "worker-run-"));
  await pool.query(
    "TRUNCATE prices.price_change, prices.price_group, prices.price_group_state, prices.price_group_check, prices.current_price, prices.chain_price_history, prices.chain_day, prices.archive_version, prices.import_run, prices.chain_product, prices.product, prices.store, prices.chain, catalogue.product_label CASCADE",
  );
});

const version = archiveVersion;

function deps(
  today: string,
  archives: ArchiveVersion[],
  zip: string,
  store = createMemoryStore(),
): IRunDependencies {
  return runDeps({ pool, workDir, today, archives, zip, store });
}

async function importDay(
  date: string,
  zip: string,
  store = createMemoryStore(),
) {
  return runOnce(deps(date, [version(date)], zip, store));
}

async function importedDays() {
  const result = await pool.query<{ data_date: string }>(
    "SELECT to_char(data_date, 'YYYY-MM-DD') AS data_date FROM prices.archive_version ORDER BY 1",
  );

  return result.rows.map((row) => row.data_date);
}

async function prices() {
  const result = await pool.query<{ row: string }>(`
    SELECT concat_ws(' ', s.code, c.code, p.price_cents, p.special_cents, p.available, to_char(p.changed_on, 'MM-DD')) AS row
    FROM prices.current_price p
    JOIN prices.store s ON s.id = p.store_id
    JOIN prices.chain_product c ON c.id = p.chain_product_id
    ORDER BY 1`);

  return result.rows.map(({ row }) => row);
}

async function changes() {
  const result = await pool.query<{ row: string }>(`
    SELECT concat_ws(' ', to_char(p.data_date, 'MM-DD'), s.code, c.code, coalesce(p.old_price_cents::text, '-'),
                     coalesce(p.new_price_cents::text, '-')) AS row
    FROM prices.price_change p
    JOIN prices.store s ON s.id = p.store_id
    JOIN prices.chain_product c ON c.id = p.chain_product_id
    ORDER BY 1`);

  return result.rows.map(({ row }) => row);
}

async function lastIds() {
  const result = await pool.query<{ ids: string }>(`
    SELECT concat_ws(' ', ${["chain", "store", "product", "chain_product"]
      .map(
        (table) =>
          `pg_sequence_last_value(pg_get_serial_sequence('prices.${table}', 'id'))`,
      )
      .join(", ")}) AS ids`);

  return result.rows[0]!.ids;
}

const HEADER =
  "store_id,product_id,price,unit_price,best_price_30,anchor_price,special_price,available,special_sale_type,anchor_price_date";

function alphaPrices(rows: string[]) {
  return fixtureArchive("day1", async (dir) => {
    await writeFile(
      join(dir, "alpha", "prices.csv"),
      [HEADER, ...rows].join("\n") + "\n",
    );
  });
}

async function parquetRows(
  store: ReturnType<typeof createMemoryStore>,
  prefix: string,
  columns: string,
) {
  const [key] = [...store.files.keys()].filter((name) =>
    name.startsWith(prefix),
  );
  const path = join(workDir, "read.parquet");

  await writeFile(path, store.files.get(key!)!);

  const duck = await (await DuckDBInstance.create(":memory:")).connect();
  const rows = (
    await duck.runAndReadAll(
      `SELECT concat_ws(' ', ${columns}) FROM '${path}' ORDER BY ALL`,
    )
  ).getRows();

  duck.closeSync();
  await rm(path);

  return rows.map(([row]) => String(row));
}

function rejects(store: ReturnType<typeof createMemoryStore>, date = "") {
  return parquetRows(
    store,
    `rejects/v1/${date}`,
    "chain, store_code, product_code, reason, price_cents, median_cents",
  );
}

// Imports into a real Postgres and DuckDB, which a busy machine slows past the 5 second default.
describe("runOnce", { timeout: 30_000 }, () => {
  it("requires explicit publication on a new database", async () => {
    await pool.query("TRUNCATE catalogue.aisle CASCADE");
    const client = await pool.connect();
    try {
      await expect(runOnce(deps("2026-11-30", [], ""))).rejects.toThrow(
        "Publish the matching catalogue",
      );
      expect(
        (await client.query("SELECT * FROM catalogue.aisle")).rowCount,
      ).toBe(0);
    } finally {
      await syncTaxonomy(client);
      client.release();
    }
  });

  it("looks up store pins after letting go of the import lock, and a pin failure fails nothing", async () => {
    let importLockFree: boolean | null = null;
    const run = {
      ...deps("2026-11-30", [], ""),
      syncPins: async () => {
        const lock = await tryRunLock(pool);

        importLockFree = lock !== null;
        await lock?.release();
        throw new Error("geocoder down");
      },
    };

    expect(await runOnce(run)).toBe("idle");
    expect(importLockFree).toBe(true);
  });

  describe("labelling", () => {
    const agree = async (
      _key: string,
      _row: unknown,
      candidates: string[],
    ) => ({
      type: candidates[0]!,
      confidence: 0.9,
    });
    const never = async () => {
      throw new Error("must not be asked");
    };

    async function sources() {
      const result = await pool.query<{ row: string }>(
        "SELECT concat_ws(' ', source, model) AS row FROM catalogue.product_label ORDER BY product_key",
      );

      return result.rows.map(({ row }) => row);
    }

    async function importWithoutKey() {
      await runOnce({
        ...deps(
          "2026-12-01",
          [version("2026-12-01")],
          await fixtureArchive("day1"),
        ),
        labelling: { geminiKey: null, decide: never },
      });
    }

    function idleRun(
      geminiKey: string | null,
      decide: typeof agree | typeof never,
    ) {
      return runOnce({
        ...deps("2026-12-01", [], ""),
        labelling: { geminiKey, decide },
      });
    }

    it("guesses an imported day's new products and has Decision 1 check them", async () => {
      expect(
        await runOnce({
          ...deps(
            "2026-12-01",
            [version("2026-12-01")],
            await fixtureArchive("day1"),
          ),
          labelling: { geminiKey: "test-key", decide: agree },
        }),
      ).toBe("imported");

      const products = await pool.query("SELECT 1 FROM prices.product");

      expect(products.rowCount).toBeGreaterThan(0);
      expect(await sources()).toEqual(
        Array.from(
          { length: products.rowCount ?? 0 },
          () => `pair ${PAIR_MODEL}`,
        ),
      );
    });

    it("guesses nothing on a run that imported nothing, and asks nothing without a key", async () => {
      await importWithoutKey();

      expect(new Set(await sources())).toEqual(
        new Set([`local ${NIGHTLY_MODEL}`]),
      );

      await pool.query("TRUNCATE catalogue.product_label");
      await idleRun(null, never);

      await expect(
        runOnce({
          ...deps("2026-12-02", [version("2026-12-02")], ""),
          downloadArchive: async () => {
            throw new Error("archive gone");
          },
          labelling: { geminiKey: null, decide: never },
        }),
      ).rejects.toThrow();
      expect(await sources()).toEqual([]);
    });

    it("checks the guesses left from earlier runs on an idle run", async () => {
      await importWithoutKey();

      expect(await idleRun("test-key", agree)).toBe("idle");
      expect(new Set(await sources())).toEqual(new Set([`pair ${PAIR_MODEL}`]));
    });

    it("asks nothing while another run holds the lock", async () => {
      await importWithoutKey();

      let asked = 0;
      const lock = await waitForRunLock(pool);

      try {
        expect(
          await idleRun("test-key", async (key, row, candidates) => {
            asked++;

            return agree(key, row, candidates);
          }),
        ).toBe("busy");
      } finally {
        await lock.release();
      }

      expect(asked).toBe(0);
    });
  });

  it("checks both files before uploading either and can retry the same day", async () => {
    const store = createMemoryStore();
    const day = "2026-12-01";
    const zip = await fixtureArchive("day1");

    store.sizes.set("other", STORAGE_LIMIT_BYTES - 1);
    await expect(importDay(day, zip, store)).rejects.toThrow("no room");
    expect(store.files.size).toBe(0);
    expect(await prices()).toEqual([]);
    const catalog = await pool.query("SELECT id FROM prices.chain_product");
    expect(catalog.rows).toEqual([]);
    const run = await pool.query("SELECT failures FROM prices.import_run");
    expect(run.rows[0].failures).toEqual([
      expect.stringMatching(/^price storage holds/),
    ]);

    store.sizes.clear();
    await expect(importDay(day, zip, store)).resolves.toBe("imported");
    expect(store.files.size).toBe(2);
  });

  it("recovers sizing when every pending archive fails", async () => {
    const store = createMemoryStore();
    await importDay("2026-12-01", await fixtureArchive("day1"), store);
    await pool.query(
      "UPDATE prices.chain_product SET sized_version=1, size_amount=99 WHERE code='P1'",
    );
    store.sizes.set("other", STORAGE_LIMIT_BYTES - 1);
    await expect(
      importDay("2026-12-02", await fixtureArchive("day2"), store),
    ).rejects.toThrow("at or over its");
    expect(
      (
        await pool.query(
          "SELECT size_amount::float8 AS amount FROM prices.chain_product WHERE code='P1'",
        )
      ).rows,
    ).toEqual([{ amount: 1 }]);
  });

  it("imports a first day without logging changes, keeping each store and product's first row", async () => {
    const store = createMemoryStore();

    expect(
      await importDay("2026-12-01", await fixtureArchive("day1"), store),
    ).toBe("imported");

    expect(await prices()).toEqual([
      "S1 P1 120 t 12-01",
      "S1 P2 99 t 12-01",
      "S2 P1 125 t 12-01",
      "S9 P1 130 12-01",
    ]);
    expect(await changes()).toEqual([]);
    expect([...store.sizes.keys()]).toEqual([
      "changes/v1/2026-12-01/2026-12-01T100700.000Z.parquet",
      "rejects/v1/2026-12-01/2026-12-01T100700.000Z.parquet",
    ]);

    const product = await pool.query(
      "SELECT key FROM prices.product ORDER BY key",
    );
    expect(product.rows.map((row) => row.key)).toEqual([
      "3850000000001",
      "alpha:P2",
    ]);
  });

  it("writes only what changed the next day and keeps a missing price for now", async () => {
    await importDay("2026-12-01", await fixtureArchive("day1"));
    await importDay("2026-12-02", await fixtureArchive("day2"));

    expect(await prices()).toEqual([
      "S1 P1 110 110 t 12-02",
      "S1 P2 99 t 12-01",
      "S2 P1 125 f 12-01",
      "S2 P2 95 t 12-02",
      "S9 P1 130 12-01",
    ]);
    expect(await changes()).toEqual([
      "12-02 S1 P1 120 110",
      "12-02 S2 P2 - 95",
    ]);

    const days = await pool.query(
      "SELECT count(*)::int AS n FROM prices.chain_day WHERE data_date = '2026-12-02'",
    );
    expect(days.rows[0].n).toBe(2);
  });

  it("delists a price missing for 7 days, but not from a partial file", async () => {
    await importDay("2026-12-01", await fixtureArchive("day1"));
    await importDay("2026-12-02", await fixtureArchive("day2"));

    const partial = await fixtureArchive("day2", async (dir) => {
      await writeFile(
        join(dir, "alpha", "prices.csv"),
        "store_id,product_id,price,unit_price,best_price_30,anchor_price,special_price,available,special_sale_type,anchor_price_date\nS9,P1,1.30,,,,,,,\n",
      );
    });
    await importDay("2026-12-09", partial);
    expect(await prices()).toContain("S1 P2 99 t 12-01");

    await importDay("2026-12-10", await fixtureArchive("day2"));
    expect(await prices()).not.toContain("S1 P2 99 t 12-01");
    expect(await changes()).toContain("12-10 S1 P2 99 -");
  });

  it("hides suspect prices, lists them as rejected and shows them again once plausible", async () => {
    const store = createMemoryStore();

    await importDay(
      "2026-12-01",
      await alphaPrices([
        "S1,P1,1.20,,,,,1,,",
        "S1,P1,1.25,,,,,1,,",
        "S1,P2,0.00,,,,,1,,",
        "S2,P1,0.10,,,5.00,,1,,",
        "S2,P2,0.99,,,,,1,,",
        "S3,P2,0.99,,,,,1,,",
        "S4,P2,0.20,,,,,1,,",
        "S5,P3,1.00,,,,,1,,",
      ]),
      store,
    );

    expect(await prices()).toEqual([
      "S1 P1 120 t 12-01",
      "S2 P2 99 t 12-01",
      "S3 P2 99 t 12-01",
    ]);
    expect(await rejects(store)).toEqual([
      "alpha S1 P1 duplicate_conflict 125",
      "alpha S1 P2 zero_price 0 99",
      "alpha S2 P1 anchor_ratio 10",
      "alpha S4 P2 median_ratio 20 99",
      "alpha S5 P3 unknown_code 100",
      "beta B1 Q1 unknown_code 200",
    ]);

    await importDay(
      "2026-12-02",
      await alphaPrices([
        "S1,P1,0.00,,,,,1,,",
        "S1,P2,0.99,,,,,1,,",
        "S2,P1,1.25,,,,,1,,",
        "S2,P2,0.99,,,,,1,,",
        "S3,P2,0.99,,,,,1,,",
        "S4,P2,0.20,,,,,1,,",
      ]),
    );

    expect(await prices()).toEqual([
      "S1 P2 99 t 12-02",
      "S2 P1 125 t 12-02",
      "S2 P2 99 t 12-01",
      "S3 P2 99 t 12-01",
    ]);
    expect(await changes()).toEqual(["12-02 S1 P2 - 99", "12-02 S2 P1 - 125"]);
  });

  it("cleans names and sizes products, taking the unit price's size over a wrong quantity", async () => {
    // An earlier test's rebuild would otherwise look newer than this import and skip the search refresh.
    await pool.query("DELETE FROM prices.search_state");

    await importDay(
      "2026-12-01",
      await alphaPrices([
        "S1,P2,1.20,2.40,,,,1,,",
        "S2,P2,1.30,2.60,,,,1,,",
        "S3,P1,1.00,1.00,,,,1,,",
      ]),
    );

    const sized = await pool.query<{ row: string }>(`
      SELECT concat_ws(' ', code, display_name, size_amount::float8, size_unit, size_source, unit_price_size::float8) AS row
      FROM prices.chain_product WHERE code IN ('P1', 'P2') ORDER BY code`);
    const searched = await pool.query<{ row: string }>(
      "SELECT concat_ws(' ', name, size_amount::float8, size_unit, min_unit_cents) AS row FROM prices.search_product ORDER BY key",
    );

    expect(sized.rows.map(({ row }) => row)).toEqual([
      "P1 Kruh 1 kom quantity",
      "P2 Mlijeko 0.5 l unit_price 0.5",
    ]);
    expect(searched.rows.map(({ row }) => row)).toEqual([
      "Kruh 1 kom 100",
      "Mlijeko",
    ]);

    // A parser upgrade must update an otherwise current search without a new archive.
    await pool.query(
      "UPDATE prices.chain_product SET sized_version=1, size_amount=99 WHERE code='P1'",
    );
    await pool.query(
      "UPDATE prices.search_product SET size_amount=99 WHERE name='Kruh'",
    );
    await importDay("2026-12-01", await alphaPrices(["S1,P2,1.20,,,,,1,,"]));
    expect(
      (
        await pool.query(
          "SELECT size_amount::float8 AS amount FROM prices.search_product WHERE name='Kruh'",
        )
      ).rows,
    ).toEqual([{ amount: 1 }]);

    // As a rolled back worker leaves it: newer than the import, but without prepared results.
    await pool.query(
      "UPDATE prices.search_state SET rebuilt_at = now() + interval '1 day', results_prepared = false",
    );
    await importDay("2026-12-01", await alphaPrices(["S1,P2,1.20,,,,,1,,"]));

    const state = await pool.query<{ results_prepared: boolean }>(
      "SELECT results_prepared FROM prices.search_state",
    );

    expect(state.rows).toEqual([{ results_prepared: true }]);
  });

  it("names a chain that stops flagging availability for a week, catch-up days included", async () => {
    const unflagged = ["S1,P1,1.20,,,,,,,", "S2,P1,1.30,,,,,,,"];

    await importDay(
      "2026-12-01",
      await alphaPrices(["S1,P1,1.20,,,,,1,,", "S2,P1,1.30,,,,,0,,"]),
    );
    expect(await availabilityDrops(pool)).toEqual([]);

    await importDay("2026-12-02", await alphaPrices(unflagged));
    expect(await prices()).toEqual(["S1 P1 120 12-01", "S2 P1 130 12-01"]);
    expect(await availabilityDrops(pool)).toEqual(["alpha"]);

    await importDay("2026-12-03", await alphaPrices(unflagged));
    expect(await availabilityDrops(pool)).toEqual(["alpha"]);

    await importDay("2026-12-09", await alphaPrices(unflagged));
    expect(await availabilityDrops(pool)).toEqual([]);
  });

  it("raises no availability alarm for an empty file", async () => {
    await importDay("2026-12-01", await alphaPrices(["S1,P1,1.20,,,,,1,,"]));
    await importDay("2026-12-02", await alphaPrices([]));

    expect(await availabilityDrops(pool)).toEqual([]);
  });

  it("hides a price of 100,000 EUR or more, sale or not, without failing the day", async () => {
    const store = createMemoryStore();

    await importDay(
      "2026-12-01",
      await alphaPrices([
        "S1,P2,20745288.00,,,,,1,,",
        "S2,P2,0.99,,,,,1,,",
        "S3,P2,0.99,,,,,1,,",
        "S4,P2,20745288.00,,,5.00,,1,,",
        "S5,P2,100000.00,,,,,1,Akcija,",
        "S6,P2,20745288.00,,,,0.89,1,,",
        "S7,P2,0.95,,,,,1,,",
        "S8,P2,20745288.00,,,,,1,,",
        "S9,P2,20745288.00,,,,,1,,",
        "S2,P1,1.00,,,,30000000.00,1,,",
        "S1,P1,99999.99,,,,,1,,",
      ]),
      store,
    );

    // The five prices at the cap are most of P2's stores, so they must stay out of its median for 0.99 to stand.
    expect(await prices()).toEqual([
      "S1 P1 9999999 t 12-01",
      "S2 P2 99 t 12-01",
      "S3 P2 99 t 12-01",
      "S7 P2 95 t 12-01",
    ]);
    expect(
      (await rejects(store)).filter((row) => row.includes("over_cap")),
    ).toEqual([
      "alpha S1 P2 over_cap 2074528800 99",
      "alpha S2 P1 over_cap 100",
      "alpha S4 P2 over_cap 2074528800 99",
      "alpha S5 P2 over_cap 10000000 99",
      "alpha S6 P2 over_cap 2074528800 99",
      "alpha S8 P2 over_cap 2074528800 99",
      "alpha S9 P2 over_cap 2074528800 99",
    ]);
  });

  it("logs a price shown again against the last price users saw", async () => {
    await importDay("2026-12-01", await fixtureArchive("day1"));
    await importDay(
      "2026-12-02",
      await alphaPrices(["S1,P1,1.20,,,,,1,,", "S2,P1,0.10,,,5.00,,1,,"]),
    );
    expect(await prices()).not.toContain("S2 P1 125 t 12-01");

    await importDay(
      "2026-12-03",
      await alphaPrices(["S1,P1,1.20,,,,,1,,", "S2,P1,1.00,,,,,1,,"]),
    );
    expect(await prices()).toContain("S2 P1 100 t 12-03");
    expect(await changes()).toEqual(["12-03 S2 P1 125 100"]);
  });

  it("drops NUL bytes from product and store text", async () => {
    const zip = await fixtureArchive("day1", async (dir) => {
      await writeFile(
        join(dir, "alpha", "products.csv"),
        "product_id,barcode,name,brand,category,unit,quantity\nP1,0003850000000001,KRUH\0,\0\0\0,,kom,1\n",
      );
      await writeFile(
        join(dir, "alpha", "stores.csv"),
        "store_id,type,address,city,zipcode\nS1\0,mali,Ulica\0 1,Zagreb,10000\n",
      );
      await writeFile(
        join(dir, "alpha", "prices.csv"),
        [HEADER, "S1\0,P1,1.20,,,,,1,,"].join("\n") + "\n",
      );
    });

    await importDay("2026-12-01", zip);

    const product = await pool.query(
      "SELECT name, brand FROM prices.chain_product WHERE code = 'P1'",
    );
    const store = await pool.query(
      "SELECT address FROM prices.store WHERE code = 'S1'",
    );

    expect(product.rows).toEqual([{ name: "KRUH", brand: null }]);
    expect(store.rows).toEqual([{ address: "Ulica 1" }]);
    expect(await prices()).toEqual(["S1 P1 120 t 12-01"]);
  });

  it("does not count a chain's own codes for one barcode as several chains", async () => {
    const store = createMemoryStore();
    const zip = await fixtureArchive("day1", async (dir) => {
      await writeFile(
        join(dir, "alpha", "products.csv"),
        "product_id,barcode,name,brand,category,unit,quantity\nP1,0003850000000001,KRUH,X,,kom,1\nP3,0003850000000001,KRUH,X,,kom,1\nP4,0003850000000001,KRUH,X,,kom,1\n",
      );
      await writeFile(
        join(dir, "alpha", "prices.csv"),
        [
          HEADER,
          "S1,P1,1.20,,,,,1,,",
          "S1,P3,1.20,,,,,1,,",
          "S1,P4,0.30,,,,,1,,",
        ].join("\n") + "\n",
      );
    });

    await importDay("2026-12-01", zip, store);
    expect(await prices()).toContain("S1 P4 30 t 12-01");
  });

  function crossChainArchive(
    stores: number,
    missing: string[] = [],
    partial: string[] = [],
  ) {
    return fixtureArchive("day1", async (dir) => {
      if (missing.includes("alpha")) {
        await rm(join(dir, "alpha"), { recursive: true });
      }

      for (const [chain, price] of [
        ["beta", "1.25"],
        ["gamma", "1.30"],
        ["delta", "0.30"],
      ] as const) {
        if (missing.includes(chain)) {
          continue;
        }

        const rows = Array.from(
          { length: partial.includes(chain) ? 1 : stores },
          (_, i) => `${chain}${i + 1},X1,${price},,,,,1,,`,
        );

        await mkdir(join(dir, chain), { recursive: true });
        await writeFile(
          join(dir, chain, "products.csv"),
          "product_id,barcode,name,brand,category,unit,quantity\nX1,3850000000001,KRUH,X,,kom,1\n",
        );
        await writeFile(
          join(dir, chain, "prices.csv"),
          [HEADER, ...rows].join("\n") + "\n",
        );
      }
    });
  }

  it("hides a price far under the median of the chains that sell the same product", async () => {
    const store = createMemoryStore();

    await importDay("2026-12-01", await crossChainArchive(3), store);

    expect(await rejects(store)).toContain(
      "delta delta1 X1 median_ratio 30 125",
    );
  });

  it("hides a store price 10 times the chain's own median, unless the others are clearing the product out", async () => {
    const store = createMemoryStore();
    const hidden = async (files: typeof store) =>
      (await rejects(files)).filter((row) => row.includes("chain_ratio"));

    await importDay(
      "2026-12-01",
      await alphaPrices([
        "S1,P1,4.49,,,,,1,,",
        "S2,P1,4.49,,,,,1,,",
        "S9,P1,89.75,,,,,1,,",
        "S1,P2,0.50,,,,0.50,1,,",
        "S2,P2,0.50,,,,0.50,1,,",
        "S9,P2,9.99,,,,,1,,",
      ]),
      store,
    );

    expect(await hidden(store)).toEqual(["alpha S9 P1 chain_ratio 8975 449"]);
    expect((await prices()).filter((row) => row.startsWith("S9"))).toEqual([
      "S9 P2 999 t 12-01",
    ]);
  });

  it("shows a regular price that returns after a sale in a file too small for its own medians", async () => {
    const stores = ["S1", "S2", "S9"];

    await importDay(
      "2026-12-01",
      await alphaPrices([
        ...stores.map((code) => `${code},P1,10.00,,,,0.50,1,,`),
        ...stores.map((code) => `${code},P2,0.99,,,,,1,,`),
      ]),
    );
    await importDay(
      "2026-12-02",
      await alphaPrices(stores.map((code) => `${code},P1,10.00,,,,,1,,`)),
    );

    expect((await prices()).filter((row) => row.includes(" P1 "))).toEqual([
      "S1 P1 1000 t 12-02",
      "S2 P1 1000 t 12-02",
      "S9 P1 1000 t 12-02",
    ]);
  });

  it("judges no price by a chain median that is a placeholder", async () => {
    await importDay(
      "2026-12-01",
      await alphaPrices([
        "S1,P1,0.01,,,,,1,,",
        "S2,P1,0.01,,,,,1,,",
        "S9,P1,2.59,,,,,1,,",
      ]),
    );

    expect((await prices()).filter((row) => row.startsWith("S9"))).toEqual([
      "S9 P1 259 t 12-01",
    ]);
  });

  it("holds a whole chain's one-day jump to 5 times its price, and believes it the next day", async () => {
    const at = (price: string) => [
      `S1,P1,${price},,,,,1,,`,
      `S2,P1,${price},,,,,1,,`,
      `S9,P1,${price},,,,,,,`,
      "S1,P2,0.99,,,,,1,,",
    ];
    const store = createMemoryStore();
    const p1 = async () =>
      (await prices()).filter((row) => row.includes(" P1 "));

    await importDay("2026-12-01", await alphaPrices(at("1.20")));
    await importDay("2026-12-02", await alphaPrices(at("9.00")), store);

    // Hidden like any suspect price: the app shows no price for the day rather than a wrong one.
    expect(await p1()).toEqual([]);
    expect(
      (await rejects(store)).filter((row) => row.includes("price_spike")),
    ).toHaveLength(3);

    // A republished file of the same day is still the first day of the jump.
    await runOnce(
      deps(
        "2026-12-02",
        [version("2026-12-02", "20:07")],
        await alphaPrices(at("9.00")),
      ),
    );

    expect(await p1()).toEqual([]);

    await importDay("2026-12-03", await alphaPrices(at("9.00")));

    expect(await p1()).toEqual([
      "S1 P1 900 t 12-03",
      "S2 P1 900 t 12-03",
      "S9 P1 900 12-03",
    ]);
  });

  it("holds a different jump the next day again", async () => {
    const at = (price: string) => [
      `S1,P1,${price},,,,,1,,`,
      `S2,P1,${price},,,,,1,,`,
      "S1,P2,0.99,,,,,1,,",
    ];

    await importDay("2026-12-01", await alphaPrices(at("1.20")));
    await importDay("2026-12-02", await alphaPrices(at("9.00")));
    await importDay(
      "2026-12-03",
      await alphaPrices([
        "S1,P1,9.00,,,,,1,,",
        "S2,P1,15.00,,,,,1,,",
        "S1,P2,0.99,,,,,1,,",
      ]),
    );

    // Judged per store: S1 repeats its jump and is believed, S2 jumps again and stays hidden.
    expect((await prices()).filter((row) => row.includes(" P1 "))).toEqual([
      "S1 P1 900 t 12-03",
    ]);
  });

  it("does not hold the regular price coming back after a deep sale", async () => {
    const at = (price: string, special: string) => [
      `S1,P1,${price},,,,${special},1,,`,
      `S2,P1,${price},,,,${special},1,,`,
      "S1,P2,0.99,,,,,1,,",
    ];

    await importDay("2026-12-01", await alphaPrices(at("10.00", "1.50")));
    await importDay("2026-12-02", await alphaPrices(at("10.00", "")));

    expect((await prices()).filter((row) => row.includes(" P1 "))).toEqual([
      "S1 P1 1000 t 12-02",
      "S2 P1 1000 t 12-02",
    ]);
  });

  it("does not count a chain that sells the product in under 3 stores", async () => {
    const store = createMemoryStore();

    await importDay("2026-12-01", await crossChainArchive(2), store);

    expect(
      (await rejects(store)).filter((row) => row.includes("median_ratio")),
    ).toEqual([]);
  });

  it("trusts a declared sale and an unavailable price, but never a zero one", async () => {
    const store = createMemoryStore();

    await importDay(
      "2026-12-01",
      await alphaPrices([
        "S1,P1,1.20,,,,,1,,",
        "S1,P2,0.00,,,,,1,Rasprodaja,",
        "S2,P1,0.10,,,5.00,,1,Rasprodaja,",
        "S2,P2,0.99,,,,,1,,",
        "S3,P2,0.99,,,,,1,,",
        "S4,P2,0.20,,,,,1,Akcija,",
        "S5,P2,0.20,,,,,0,,",
      ]),
      store,
    );

    expect(await prices()).toEqual([
      "S1 P1 120 t 12-01",
      "S2 P1 10 t 12-01",
      "S2 P2 99 t 12-01",
      "S3 P2 99 t 12-01",
      "S4 P2 20 t 12-01",
      "S5 P2 20 f 12-01",
    ]);
    expect(await rejects(store)).toEqual([
      "alpha S1 P2 zero_price 0 99",
      "beta B1 Q1 unknown_code 200",
    ]);
  });

  it("hides a declared sale at 0.01, trusts a special price as declared and ignores a zero special", async () => {
    const store = createMemoryStore();

    await importDay(
      "2026-12-01",
      await alphaPrices([
        "S1,P2,0.99,,,,,1,,",
        "S2,P2,0.99,,,,,1,,",
        "S3,P2,0.99,,,,,1,,",
        "S4,P2,0.99,,,,0.01,1,Akcija,",
        "S5,P2,0.99,,,,0.20,1,,",
        "S6,P2,0.99,,,,0.00,1,,",
        "S7,P2,0.20,,,,0.20,1,,",
      ]),
      store,
    );

    expect(await prices()).toEqual([
      "S1 P2 99 t 12-01",
      "S2 P2 99 t 12-01",
      "S3 P2 99 t 12-01",
      "S5 P2 99 20 t 12-01",
      "S6 P2 99 t 12-01",
      "S7 P2 20 20 t 12-01",
    ]);
    expect(await rejects(store)).toEqual([
      "alpha S4 P2 cent_sale 99 99",
      "beta B1 Q1 unknown_code 200",
    ]);
  });

  it("keeps no unit price when a store's copies of a product disagree on it", async () => {
    const store = createMemoryStore();

    await importDay(
      "2026-12-01",
      await alphaPrices([
        "S1,P1,1.20,10.00,,,,1,,",
        "S1,P1,1.20,12.00,,,,1,,",
        "S2,P1,1.20,10.00,,,,1,,",
      ]),
      store,
    );

    expect(
      await parquetRows(
        store,
        "changes/v1/",
        "store_code, product_code, coalesce(unit_price_cents::VARCHAR, '-')",
      ),
    ).toEqual(["S1 P1 -", "S2 P1 1000"]);
    expect(await rejects(store)).toEqual(["beta B1 Q1 unknown_code 200"]);
  });

  it("judges against a missing chain's last medians for 3 days, then without them", async () => {
    const store = createMemoryStore();
    const hidden = "delta delta1 X1 median_ratio 30 125";

    await importDay("2026-12-01", await crossChainArchive(3, ["alpha"]), store);
    await importDay(
      "2026-12-02",
      await crossChainArchive(3, ["alpha", "gamma"]),
      store,
    );
    await importDay(
      "2026-12-05",
      await crossChainArchive(3, ["alpha", "gamma"]),
      store,
    );

    expect(await rejects(store, "2026-12-01")).toContain(hidden);
    expect(await rejects(store, "2026-12-02")).toContain(hidden);
    expect(await rejects(store, "2026-12-05")).not.toContain(hidden);
  });

  it("keeps the last medians when the disk copy only fell behind Postgres", async () => {
    const store = createMemoryStore();

    await importDay("2026-12-01", await crossChainArchive(3, ["alpha"]), store);

    const duck = await (
      await DuckDBInstance.create(join(workDir, "state", "prices.duckdb"))
    ).connect();

    await duck.run("UPDATE meta SET applied = 'behind'");
    duck.closeSync();

    await importDay(
      "2026-12-02",
      await crossChainArchive(3, ["alpha", "gamma"]),
      store,
    );

    expect(await rejects(store, "2026-12-02")).toContain(
      "delta delta1 X1 median_ratio 30 125",
    );
  });

  it("judges against a half-empty chain's last medians", async () => {
    const store = createMemoryStore();

    await importDay("2026-12-01", await crossChainArchive(3, ["alpha"]), store);
    await importDay(
      "2026-12-02",
      await crossChainArchive(3, ["alpha"], ["gamma"]),
      store,
    );

    expect(await rejects(store, "2026-12-02")).toContain(
      "delta delta1 X1 median_ratio 30 125",
    );
  });

  it("treats a file with under 80% of the chain's stores as partial", async () => {
    await importDay("2026-12-01", await fixtureArchive("day1"));
    await importDay(
      "2026-12-08",
      await alphaPrices([
        "S1,P1,1.20,,,,,1,,",
        "S2,P1,1.25,,,,,1,,",
        "S1,P2,0.99,,,,,1,,",
      ]),
    );

    // Two of three stores passed the old 60% check; a week later S9's price would have been delisted.
    expect(await prices()).toContain("S9 P1 130 12-01");
  });

  it("holds a chain whose store codes were replaced, then links the stores by address when the codes repeat", async () => {
    const renumbered = await fixtureArchive("day1", async (dir) => {
      await writeFile(
        join(dir, "alpha", "stores.csv"),
        "store_id,type,address,city,zipcode\nN1,mali,Ulica 1,Zagreb,10000\nN2,mali,Ulica 2,Split,21000\n",
      );
      await writeFile(
        join(dir, "alpha", "prices.csv"),
        [
          HEADER,
          "N1,P1,1.20,,,,,1,,",
          "N2,P1,1.25,,,,,1,,",
          "N9,P1,1.30,,,,,,,",
        ].join("\n") + "\n",
      );
    });

    await importDay("2026-12-01", await fixtureArchive("day1"));
    const before = await prices();

    await importDay("2026-12-02", renumbered);
    expect(await prices()).toEqual(before);

    const blocked = createMemoryStore();
    blocked.sizes.set("other", STORAGE_LIMIT_BYTES - 1);
    await expect(importDay("2026-12-03", renumbered, blocked)).rejects.toThrow(
      "no room",
    );
    expect(await prices()).toEqual(before);

    await importDay("2026-12-03", renumbered);
    expect(await prices()).toEqual([
      "N1 P1 120 t 12-01",
      "N1 P2 99 t 12-01",
      "N2 P1 125 t 12-01",
      "N9 P1 130 12-03",
      "S9 P1 130 12-01",
    ]);
  });

  it("does not hold a chain when partial files bring known stores", async () => {
    const all = ["S1", "S2", "S3", "S4", "S5", "S6"];

    await importDay(
      "2026-12-01",
      await alphaPrices(all.map((code) => `${code},P1,1.00,,,,,1,,`)),
    );
    await importDay(
      "2026-12-02",
      await alphaPrices(
        all.slice(0, 3).map((code) => `${code},P1,1.00,,,,,1,,`),
      ),
    );
    await importDay(
      "2026-12-03",
      await alphaPrices(all.slice(3).map((code) => `${code},P1,1.20,,,,,1,,`)),
    );

    expect(await prices()).toContain("S4 P1 120 t 12-03");
  });

  it("drops a one-day change of store codes when the old codes return", async () => {
    const renumbered = await alphaPrices([
      "N1,P1,1.20,,,,,1,,",
      "N2,P1,1.25,,,,,1,,",
      "N9,P1,1.30,,,,,,,",
    ]);

    await importDay("2026-12-01", await fixtureArchive("day1"));
    const before = await prices();

    await importDay("2026-12-02", renumbered);
    await importDay("2026-12-03", await fixtureArchive("day1"));
    await importDay("2026-12-04", renumbered);
    expect(await prices()).toEqual(before);
  });

  it("draws no new ids for known chains, stores and products", async () => {
    const zip = await fixtureArchive("day1");

    await runOnce(deps("2026-12-01", [version("2026-12-01")], zip));
    const before = await lastIds();

    await runOnce(deps("2026-12-01", [version("2026-12-01", "15:07")], zip));
    expect(await lastIds()).toEqual(before);
  });

  it("rebuilds its disk copy from Postgres when the copy is lost", async () => {
    await importDay("2026-12-01", await fixtureArchive("day1"));
    await rm(join(workDir, "state"), { recursive: true, force: true });

    await importDay("2026-12-02", await fixtureArchive("day2"));

    expect(await changes()).toEqual([
      "12-02 S1 P1 120 110",
      "12-02 S2 P2 - 95",
    ]);
  });

  it("skips a version Postgres already has and leaves no import folders behind", async () => {
    const zip = await fixtureArchive("day1");

    await importDay("2026-12-01", zip);
    expect(await importDay("2026-12-01", zip)).toBe("idle");
    expect((await readdir(workDir)).filter((name) => name !== "state")).toEqual(
      [],
    );
  });

  it("still imports today's version when yesterday's fails, then reports the failure", async () => {
    const zip = await fixtureArchive("day1");
    const yesterday = version("2026-12-01", "20:07");
    const today = version("2026-12-02");
    const failing: IRunDependencies = {
      ...deps("2026-12-02", [yesterday, today], zip),
      downloadArchive: async (archive, path) => {
        if (archive.date === yesterday.date) {
          throw new Error("broken archive");
        }

        await copyFile(zip, path);
        return { path, etag: null };
      },
    };

    await expect(runOnce(failing)).rejects.toThrow(
      "1 archive version(s) failed",
    );

    const ledger = await pool.query(
      "SELECT to_char(data_date, 'YYYY-MM-DD') AS d FROM prices.archive_version",
    );
    expect(ledger.rows.map((row) => row.d)).toEqual(["2026-12-02"]);
    expect(await runOnce(failing)).toBe("idle");
  });

  it("records nothing when the archive was republished during the download", async () => {
    const lists = [[version("2026-12-01")], [version("2026-12-01", "15:07")]];
    const republishing: IRunDependencies = {
      ...deps("2026-12-01", [], await fixtureArchive("day1")),
      fetchArchiveList: async () => lists.shift() ?? [],
    };

    await expect(runOnce(republishing)).rejects.toThrow("republished");
    expect(await prices()).toEqual([]);
  });

  it("skips the run while a history load or another import holds the lock", async () => {
    const lock = await waitForRunLock(pool);

    try {
      expect(await importDay("2026-12-01", await fixtureArchive("day1"))).toBe(
        "busy",
      );
    } finally {
      await lock.release();
    }

    expect(await prices()).toEqual([]);
  });

  it("removes folders a crashed run left behind and keeps recent ones", async () => {
    const abandoned = join(workDir, "2026-12-05-old");
    const recent = join(workDir, "2026-12-06-busy");

    await mkdir(abandoned);
    await mkdir(recent);
    await utimes(
      abandoned,
      new Date("2026-12-06T01:00:00Z"),
      new Date("2026-12-06T01:00:00Z"),
    );
    await utimes(
      recent,
      new Date("2026-12-06T10:00:00Z"),
      new Date("2026-12-06T10:00:00Z"),
    );

    await runOnce(deps("2026-12-06", [], ""));

    expect(await readdir(workDir)).toEqual(["2026-12-06-busy"]);
  });

  it("imports every day it missed while it was down, oldest first", async () => {
    const zip = await fixtureArchive("day1");
    await importDay("2026-12-01", zip);

    const missed = ["2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"];
    expect(
      await runOnce(
        deps(
          "2026-12-05",
          missed.map((date) => version(date)),
          zip,
        ),
      ),
    ).toBe("imported");

    const result = await pool.query<{ data_date: string }>(
      "SELECT to_char(data_date, 'YYYY-MM-DD') AS data_date FROM prices.archive_version ORDER BY imported_at",
    );
    expect(result.rows.map((row) => row.data_date)).toEqual([
      "2026-12-01",
      ...missed,
    ]);
  }, 30_000);

  it("holds newer days back for a failing day for a few runs, then imports them and skips it", async () => {
    const zip = await fixtureArchive("day1");
    await importDay("2026-12-01", zip);
    const archives = [version("2026-12-02"), version("2026-12-03")];
    const brokenSecond: IRunDependencies = {
      ...deps("2026-12-03", archives, zip),
      downloadArchive: async (archive, path) => {
        if (archive.date === "2026-12-02") throw new Error("connection reset");
        await copyFile(zip, path);
        return { path, etag: '"fixture"' };
      },
    };

    await expect(runOnce(brokenSecond)).rejects.toThrow("connection reset");
    expect(await importedDays()).toEqual(["2026-12-01"]);

    for (let attempt = 0; attempt < 5; attempt++) {
      await runOnce(brokenSecond).catch(() => undefined);
    }
    await expect(runOnce(brokenSecond)).rejects.toThrow("connection reset");
    expect(await importedDays()).toEqual(["2026-12-01", "2026-12-03"]);
  }, 60_000);

  it("allows a smaller new day past a republish with no room", async () => {
    const zip = await fixtureArchive("day1");
    await importDay("2026-12-01", zip);
    const store = createMemoryStore();
    let listings = 0;
    store.listFiles = async () =>
      ++listings === 1 ? [{ key: "other", size: STORAGE_LIMIT_BYTES - 1 }] : [];
    const archives = [version("2026-12-01", "20:07"), version("2026-12-02")];

    await expect(
      runOnce(deps("2026-12-02", archives, zip, store)),
    ).rejects.toThrow("no room");
    expect(await importedDays()).toEqual(["2026-12-01", "2026-12-02"]);
    expect(store.files.size).toBe(2);
  }, 30000);

  it("does not hold the next day back for a failing republish of a day already imported", async () => {
    const zip = await fixtureArchive("day1");
    await importDay("2026-12-01", zip);
    const republished = version("2026-12-01", "20:07");
    const brokenRepublish: IRunDependencies = {
      ...deps("2026-12-02", [republished, version("2026-12-02")], zip),
      downloadArchive: async (archive, path) => {
        if (archive === republished) throw new Error("connection reset");
        await copyFile(zip, path);
        return { path, etag: '"fixture"' };
      },
    };

    await expect(runOnce(brokenRepublish)).rejects.toThrow("connection reset");
    expect(await importedDays()).toEqual(["2026-12-01", "2026-12-02"]);
  }, 30_000);
});
