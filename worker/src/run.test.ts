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

import type { ArchiveVersion } from "./archive/list.js";
import { waitForRunLock } from "./db/run-lock.js";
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
    "TRUNCATE prices.price_change, prices.current_price, prices.chain_day, prices.archive_version, prices.import_run, prices.chain_product, prices.product, prices.store, prices.chain CASCADE",
  );
});

function version(date: string, hour = "11:07"): ArchiveVersion {
  return {
    date,
    url: `https://example.test/${date}.zip`,
    size: 1,
    updated: `${date}T${hour}:00+01:00`,
  };
}

function deps(
  today: string,
  archives: ArchiveVersion[],
  zip: string,
  store = createMemoryStore(),
): IRunDependencies {
  return {
    store,
    pool,
    workDir,
    now: () => new Date(`${today}T10:30:00Z`),
    fetchArchiveList: async () => archives,
    downloadArchive: async (_: ArchiveVersion, path: string) => {
      await copyFile(zip, path);
      return { path, etag: '"fixture"' };
    },
  };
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

async function rejects(store: ReturnType<typeof createMemoryStore>) {
  const [key] = [...store.files.keys()].filter((name) =>
    name.startsWith("rejects/"),
  );
  const path = join(workDir, "rejects.parquet");

  await writeFile(path, store.files.get(key!)!);

  const duck = await (await DuckDBInstance.create(":memory:")).connect();
  const rows = (
    await duck.runAndReadAll(
      `SELECT concat_ws(' ', chain, store_code, product_code, reason, price_cents, median_cents)
       FROM '${path}' ORDER BY ALL`,
    )
  ).getRows();

  duck.closeSync();
  await rm(path);

  return rows.map(([row]) => String(row));
}

// Imports into a real Postgres and DuckDB, which a busy machine slows past the 5 second default.
describe("runOnce", { timeout: 30_000 }, () => {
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

  function crossChainArchive(stores: number) {
    return fixtureArchive("day1", async (dir) => {
      for (const [chain, price] of [
        ["beta", "1.25"],
        ["gamma", "1.30"],
        ["delta", "0.30"],
      ] as const) {
        const rows = Array.from(
          { length: stores },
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

  it("treats a file with under 60% of the chain's stores as partial", async () => {
    await importDay("2026-12-01", await fixtureArchive("day1"));
    await importDay(
      "2026-12-08",
      await alphaPrices([
        "S1,P1,1.20,,,,,1,,",
        "S1,P2,0.99,,,,,1,,",
        "S1,P3,0.50,,,,,1,,",
      ]),
    );

    expect(await prices()).toContain("S2 P1 125 t 12-01");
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

  it("skips the run while a replay or another import holds the lock", async () => {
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
