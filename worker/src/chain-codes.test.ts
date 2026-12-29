import { mkdtemp, rm, writeFile } from "node:fs/promises";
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

import { moveChainScopedCodes } from "./import/chain-scoped-codes.js";
import { runOnce } from "./run.js";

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
  workDir = await mkdtemp(join(tmpdir(), "worker-codes-"));
  await pool.query(
    "TRUNCATE prices.price_change, prices.price_group, prices.price_group_state, prices.price_group_check, prices.current_price, prices.chain_price_history, prices.chain_day, prices.archive_version, prices.import_run, prices.chain_product, prices.product, prices.store, prices.chain CASCADE",
  );
});

const HEADER = "product_id,barcode,name,brand,category,unit,quantity";

// Day 1's alpha prices with the products file replaced.
function alphaProducts(rows: string) {
  return fixtureArchive("day1", async (dir) => {
    await rm(join(dir, "beta"), { recursive: true });
    await writeFile(join(dir, "alpha", "products.csv"), `${HEADER}\n${rows}`);
  });
}

async function importDay(
  date: string,
  rows: string,
  store = createMemoryStore(),
) {
  await runOnce(
    runDeps({
      pool,
      workDir,
      today: date,
      archives: [archiveVersion(date)],
      zip: await alphaProducts(rows),
      store,
    }),
  );
}

// "<kind> <store> <product key>" for each row of a day's R2 change file.
async function changeRows(
  store: ReturnType<typeof createMemoryStore>,
  date: string,
) {
  const [key] = [...store.files.keys()].filter((name) =>
    name.startsWith(`changes/v1/${date}`),
  );
  const dir = await mkdtemp(join(tmpdir(), "worker-codes-read-"));
  const path = join(dir, "day.parquet");

  await writeFile(path, store.files.get(key!)!);

  const duck = await (await DuckDBInstance.create(":memory:")).connect();
  const rows = (
    await duck.runAndReadAll(
      `SELECT concat_ws(' ', kind, store_code, product_key) FROM '${path}' ORDER BY ALL`,
    )
  ).getRows();

  duck.closeSync();
  await rm(dir, { recursive: true });

  return rows.map(([row]) => String(row));
}

// "<code> <product key> <current or the day it was replaced> <stores priced>" per chain product.
async function codes() {
  const result = await pool.query<{ row: string }>(`
    SELECT concat_ws(' ', c.code, p.key, coalesce(to_char(c.replaced_on, 'MM-DD'), 'current'),
                     (SELECT count(*) FROM prices.current_price cp WHERE cp.chain_product_id = c.id)) AS row
    FROM prices.chain_product c JOIN prices.product p ON p.id = c.product_id
    ORDER BY c.code, c.id`);

  return result.rows.map(({ row }) => row);
}

const P2 = "P2,,MLIJEKO,Y,,l,1\n";
const OLD = `P1,3850000000001,KRUH,X,,kom,1\n${P2}`;
const NEW = `P1,3850000000002,KRUH,X,,kom,1\n${P2}`;

function december(day: number) {
  return `2026-12-${String(day).padStart(2, "0")}`;
}

// Imports the same products file on each day from `first` to `last` of December 2026.
async function importDays(first: number, last: number, rows: string) {
  for (let day = first; day <= last; day++) {
    await importDay(december(day), rows);
  }
}

describe("a chain's product codes", { timeout: 120_000 }, () => {
  it("on an in-store barcode move to their chain key at once, with their prices and history", async () => {
    const IN_STORE = `P1,2012345678901,KRUH,X,,kom,1\n${P2}`;

    await importDays(1, 1, IN_STORE);
    // As the import keyed them before the chain key rule: P1 on its in-store barcode.
    await pool.query(`
      INSERT INTO prices.product (key) VALUES ('2012345678901');
      UPDATE prices.chain_product SET product_id = (SELECT id FROM prices.product WHERE key = '2012345678901')
      WHERE code = 'P1'`);
    await importDays(2, 2, IN_STORE);

    expect(await codes()).toEqual([
      "P1 alpha:P1 current 3",
      "P2 alpha:P2 current 1",
    ]);

    const history = await pool.query<{ days: string }>(`
      SELECT string_agg(to_char(h.data_date, 'MM-DD'), ',' ORDER BY h.data_date) AS days
      FROM prices.chain_price_history h JOIN prices.chain_product c ON c.id = h.chain_product_id WHERE c.code = 'P1'`);

    expect(history.rows[0]!.days).toBe("12-01");
  });

  it("on an in-store barcode switch back to the chain key row they had before", async () => {
    await importDays(1, 1, `P1,,KRUH,X,,kom,1\n${P2}`);
    // As the import keyed a later in-store barcode before the chain key rule: a switch away from alpha:P1.
    await pool.query(`
      INSERT INTO prices.product (key) VALUES ('2012345678901');
      UPDATE prices.chain_product SET replaced_on = '2026-12-01' WHERE code = 'P1';
      INSERT INTO prices.chain_product (chain_id, code, product_id, barcode, first_seen)
      SELECT chain_id, code, (SELECT id FROM prices.product WHERE key = '2012345678901'), '2012345678901', '2026-12-01'
      FROM prices.chain_product WHERE code = 'P1'`);
    await importDays(2, 2, `P1,2012345678901,KRUH,X,,kom,1\n${P2}`);

    expect(await codes()).toEqual([
      "P1 alpha:P1 current 3",
      "P1 2012345678901 12-02 0",
      "P2 alpha:P2 current 1",
    ]);
  });

  it("on their chain key only because the file dropped their barcode go back to their last barcode", async () => {
    await importDays(1, 1, OLD);
    // As an older import left a code whose file stopped giving its barcode: a switch to alpha:P1.
    await pool.query(`
      INSERT INTO prices.product (key) VALUES ('alpha:P1');
      UPDATE prices.chain_product SET replaced_on = '2026-12-01' WHERE code = 'P1';
      INSERT INTO prices.chain_product (chain_id, code, product_id, barcode, first_seen)
      SELECT chain_id, code, (SELECT id FROM prices.product WHERE key = 'alpha:P1'), 'alpha:P1', '2026-12-01'
      FROM prices.chain_product WHERE code = 'P1'`);
    await importDays(2, 3, `P1,alpha:P1,KRUH,X,,kom,1\n${P2}`);

    expect(await codes()).toEqual([
      "P1 3850000000001 current 3",
      "P1 alpha:P1 12-02 0",
      "P2 alpha:P2 current 1",
    ]);
  });

  it("on their chain key take a new barcode the file gives at once, not their last one", async () => {
    await importDays(1, 1, OLD);
    await pool.query(`
      INSERT INTO prices.product (key) VALUES ('alpha:P1');
      UPDATE prices.chain_product SET replaced_on = '2026-12-01' WHERE code = 'P1';
      INSERT INTO prices.chain_product (chain_id, code, product_id, barcode, first_seen)
      SELECT chain_id, code, (SELECT id FROM prices.product WHERE key = 'alpha:P1'), 'alpha:P1', '2026-12-01'
      FROM prices.chain_product WHERE code = 'P1'`);
    await importDays(2, 2, NEW);

    expect(await codes()).toEqual([
      "P1 3850000000001 12-01 0",
      "P1 alpha:P1 12-02 0",
      "P1 3850000000002 current 3",
      "P2 alpha:P2 current 1",
    ]);
  });

  it("move to their new barcode once the old one is missing for a week, taking prices and leaving history", async () => {
    await importDays(1, 1, OLD);
    await importDays(2, 7, NEW);

    expect(await codes()).toEqual([
      "P1 3850000000001 current 3",
      "P2 alpha:P2 current 1",
    ]);

    await importDays(8, 8, NEW);

    expect(await codes()).toEqual([
      "P1 3850000000001 12-08 0",
      "P1 3850000000002 current 3",
      "P2 alpha:P2 current 1",
    ]);

    const history = await pool.query<{ row: string }>(`
      SELECT concat_ws(' ', to_char(h.data_date, 'MM-DD'), p.key, h.stores) AS row
      FROM prices.chain_price_history h
      JOIN prices.chain_product c ON c.id = h.chain_product_id JOIN prices.product p ON p.id = c.product_id
      WHERE c.code = 'P1' ORDER BY 1`);

    expect(history.rows.map(({ row }) => row)).toEqual([
      "12-01 3850000000001 3",
      "12-08 3850000000001 0",
      "12-08 3850000000002 3",
    ]);
  });

  it("stay on their barcode while the file lists it again within the week", async () => {
    await importDays(1, 1, OLD);
    await importDays(2, 4, NEW);
    await importDays(5, 5, OLD);
    await importDays(6, 11, NEW);

    expect(await codes()).toEqual([
      "P1 3850000000001 current 3",
      "P2 alpha:P2 current 1",
    ]);
  });

  it("count files that leave the code out altogether, but not files without a barcode for it", async () => {
    await importDays(1, 1, OLD);
    await importDays(2, 4, P2);
    await importDays(5, 9, `P1,,KRUH,X,,kom,1\n${P2}`);
    await importDays(10, 12, NEW);

    expect(await codes()).toEqual([
      "P1 3850000000001 current 3",
      "P2 alpha:P2 current 1",
    ]);

    await importDays(13, 13, NEW);

    expect(await codes()).toEqual([
      "P1 3850000000001 12-13 0",
      "P1 3850000000002 current 3",
      "P2 alpha:P2 current 1",
    ]);
  });

  it("count a republished day once", async () => {
    await importDays(1, 1, OLD);
    await importDays(2, 7, NEW);

    for (const hour of ["15:07", "20:07"]) {
      await runOnce(
        runDeps({
          pool,
          workDir,
          today: december(7),
          archives: [archiveVersion(december(7), hour)],
          zip: await alphaProducts(NEW),
        }),
      );
    }

    expect(await codes()).toEqual([
      "P1 3850000000001 current 3",
      "P2 alpha:P2 current 1",
    ]);
  });

  it("count no code as left out of a cut-off file, also when its day is republished", async () => {
    const full = `${OLD}P3,3850000000003,SOL,Z,,kg,1\nP4,3850000000004,ŠEĆER,Z,,kg,1\n`;

    await importDays(1, 1, full);

    for (const hour of ["11:07", "20:07"]) {
      await runOnce(
        runDeps({
          pool,
          workDir,
          today: december(2),
          archives: [archiveVersion(december(2), hour)],
          zip: await alphaProducts(P2),
        }),
      );
    }

    const missed = await pool.query<{ code: string; missing_files: number }>(
      "SELECT code, missing_files FROM prices.chain_product WHERE replaced_on IS NULL ORDER BY code",
    );

    expect(
      missed.rows.map((row) => `${row.code} ${row.missing_files}`),
    ).toEqual(["P1 0", "P2 0", "P3 0", "P4 0"]);
  });

  it("end the old barcode's store prices in the day's history file", async () => {
    const store = createMemoryStore();

    await importDays(1, 1, OLD);
    await importDays(2, 7, NEW);
    await importDay(december(8), NEW, store);

    expect(await changeRows(store, december(8))).toEqual([
      "new S1 3850000000002",
      "new S2 3850000000002",
      "new S9 3850000000002",
      "removed S1 3850000000001",
      "removed S2 3850000000001",
      "removed S9 3850000000001",
    ]);
  });

  it("keep a barcode the file still lists, whatever the row order", async () => {
    await importDay(
      december(1),
      `P1,3850000000001,KRUH,X,,kom,1\nP1,3850000000002,KRUH,X,,kom,1\n${P2}`,
    );
    await importDay(
      december(2),
      `P1,3850000000002,KRUH,X,,kom,1\nP1,3850000000001,KRUH,X,,kom,1\n${P2}`,
    );

    expect(await codes()).toEqual([
      "P1 3850000000001 current 3",
      "P2 alpha:P2 current 1",
    ]);
  });

  it("keep their last barcode when the file drops it", async () => {
    await importDays(1, 1, OLD);
    await importDays(2, 9, `P1,,KRUH,X,,kom,1\n${P2}`);

    expect(await codes()).toEqual([
      "P1 3850000000001 current 3",
      "P2 alpha:P2 current 1",
    ]);
  });

  it("move from no barcode to their first one at once", async () => {
    await importDays(1, 1, OLD);
    await importDay(
      december(2),
      `P1,3850000000001,KRUH,X,,kom,1\nP2,3850000000009,MLIJEKO,Y,,l,1\n`,
    );

    expect(await codes()).toEqual([
      "P1 3850000000001 current 3",
      "P2 alpha:P2 12-02 0",
      "P2 3850000000009 current 1",
    ]);
  });

  it("leave a code without a barcode once the file lists one next to the empty row", async () => {
    await importDays(1, 1, OLD);
    await importDay(
      december(2),
      `P1,3850000000001,KRUH,X,,kom,1\nP2,,MLIJEKO,Y,,l,1\nP2,3850000000009,MLIJEKO,Y,,l,1\n`,
    );

    expect(await codes()).toEqual([
      "P1 3850000000001 current 3",
      "P2 alpha:P2 12-02 0",
      "P2 3850000000009 current 1",
    ]);
  });

  it("revive their old row when the barcode switches back for a week", async () => {
    await importDays(1, 1, OLD);
    await importDays(2, 8, NEW);
    await importDays(9, 15, OLD);

    expect(await codes()).toEqual([
      "P1 3850000000001 current 3",
      "P1 3850000000002 12-15 0",
      "P2 alpha:P2 current 1",
    ]);
  });

  it("follow the newest file's name, brand, unit and quantity, but keep a detail it leaves empty", async () => {
    const details = async () =>
      (
        await pool.query<{ row: string }>(
          "SELECT concat_ws('|', name, brand, unit, quantity) AS row FROM prices.chain_product WHERE code = 'P1'",
        )
      ).rows.map(({ row }) => row);

    await importDays(1, 1, `P1,3850000000001,PLO?ICA,X,,kom,1\n${P2}`);
    await importDays(2, 2, `P1,3850000000001,PLOČICA 50 g,,,kg,",05"\n${P2}`);
    expect(await details()).toEqual(["PLOČICA 50 g|X|kg|,05"]);

    // Day 2's products stay, as when its upload failed after the catalog committed, and day 1 imports again.
    await pool.query("TRUNCATE prices.archive_version CASCADE");
    await importDays(1, 1, `P1,3850000000001,PLO?ICA,Y,,kom,1\n${P2}`);
    expect(await details()).toEqual(["PLOČICA 50 g|X|kg|,05"]);
    expect(
      (await pool.query("SELECT 1 FROM prices.archive_version")).rowCount,
    ).toBe(1);
  });
});

it.each([true, false])(
  "keeps the original Boso history row on repeat imports (earlier beer row: %s)",
  async (earlier) => {
    await importDays(1, 1, `P1,4003024001608,PIVO,X,,L,2\n${P2}`);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const {
        rows: [row],
      } = await client.query(
        "UPDATE prices.chain_product SET code='001608' WHERE code='P1' RETURNING id,chain_id",
      );
      if (earlier)
        await client.query(`
    INSERT INTO prices.product (key) VALUES ('3850131001608'),('boso:001608');
    INSERT INTO prices.chain_product(chain_id,code,product_id,first_seen,replaced_on)
    SELECT chain_id,code,(SELECT id FROM prices.product WHERE key='boso:001608'),'2026-11-29','2026-11-30'
    FROM prices.chain_product WHERE code='001608';
    UPDATE prices.chain_product SET replaced_on = '2026-12-01' WHERE code='001608' AND replaced_on IS NULL;
    INSERT INTO prices.chain_product(chain_id,code,product_id,first_seen)
    SELECT chain_id,code,(SELECT id FROM prices.product WHERE key='3850131001608'),'2026-12-02'
    FROM prices.chain_product WHERE code='001608' AND barcode='4003024001608'`);
      for (const moved of [1, 0])
        expect(
          await moveChainScopedCodes(
            client,
            "boso",
            row.chain_id,
            "2026-12-03",
          ),
        ).toBe(moved);
      const history = await client.query(
        `SELECT DISTINCT coalesce(l.product_key,p.key) AS key, c.barcode
           FROM prices.chain_product c JOIN prices.product p ON p.id=c.product_id
           JOIN prices.chain_price_history h ON h.chain_product_id=c.id
           LEFT JOIN catalogue.current_link l ON l.member_key=p.key WHERE c.id=$1`,
        [row.id],
      );
      expect(history.rows).toEqual([
        {
          key: "3850131001608",
          barcode: "4003024001608",
        },
      ]);
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
  },
);
