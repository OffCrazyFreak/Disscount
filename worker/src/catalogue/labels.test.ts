import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import type pg from "pg";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";

import { startPricesDatabase } from "../../test/postgres.js";

import { loadLabels } from "./labels.js";
import { syncTaxonomy, TAXONOMY } from "./taxonomy.js";

let container: StartedPostgreSqlContainer;
let pool: pg.Pool;
let dir: string;

beforeAll(async () => {
  ({ container, pool } = await startPricesDatabase());
}, 120_000);

afterAll(async () => {
  await pool?.end();
  await container?.stop();
}, 60_000);

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "worker-labels-"));
  await pool.query(
    "TRUNCATE catalogue.product_label, catalogue.product_type, catalogue.aisle, prices.chain_product, prices.product, prices.chain CASCADE",
  );
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

async function withClient<T>(work: (client: pg.PoolClient) => Promise<T>) {
  const client = await pool.connect();

  try {
    return await work(client);
  } finally {
    client.release();
  }
}

async function load(lines: object[]) {
  const path = join(dir, "labels.jsonl");

  await writeFile(path, lines.map((line) => JSON.stringify(line)).join("\n"));

  return withClient((client) => loadLabels(client, path));
}

function label(key: string, type: string, source = "haiku") {
  return {
    key,
    type,
    source,
    level: source === "haiku" ? 3 : null,
    probability: null,
    model: "claude-haiku-5-5",
    labelledOn: "2026-12-11",
  };
}

async function labels() {
  const result = await pool.query<{ row: string }>(
    "SELECT concat_ws(' ', product_key, type_id, source) AS row FROM catalogue.product_label ORDER BY product_key",
  );

  return result.rows.map(({ row }) => row);
}

describe("product types and labels", { timeout: 120_000 }, () => {
  it("loads the bundled taxonomy and drops a type the file no longer has", async () => {
    await withClient((client) => syncTaxonomy(client));

    const counts = await pool.query<{ aisles: string; types: string }>(
      "SELECT (SELECT count(*) FROM catalogue.aisle) AS aisles, (SELECT count(*) FROM catalogue.product_type) AS types",
    );
    expect(counts.rows[0]).toEqual({ aisles: "29", types: "360" });

    const [first, ...rest] = TAXONOMY.aisles;
    const smaller = {
      ...TAXONOMY,
      aisles: [{ ...first!, types: first!.types.slice(1) }, ...rest],
    };

    await withClient((client) => syncTaxonomy(client, smaller));

    const gone = await pool.query(
      "SELECT 1 FROM catalogue.product_type WHERE id = $1",
      [first!.types[0]!.id],
    );
    expect(gone.rowCount).toBe(0);
  });

  it("maps retired types directly to active types", () => {
    const active = new Set(
      TAXONOMY.aisles.flatMap((aisle) => aisle.types.map((type) => type.id)),
    );

    for (const [source, target] of Object.entries(TAXONOMY.merged)) {
      expect(active.has(source)).toBe(false);
      expect(active.has(target)).toBe(true);
    }
  });

  it("imports a retired type under its current name", async () => {
    await withClient((client) => syncTaxonomy(client));
    await load([label("3850000000009", "kefir-buttermilk")]);
    expect(await labels()).toEqual(["3850000000009 yogurt haiku"]);
  });

  it("moves the labels of a merged type to the type it was merged into", async () => {
    await pool.query(
      `INSERT INTO catalogue.product_label (product_key, taxonomy_version, type_id, source, model, labelled_on)
       VALUES ('3850000000009', '2', 'kefir-buttermilk', 'haiku', 'claude-haiku-5-5', '2026-12-11')`,
    );

    await withClient((client) => syncTaxonomy(client));

    const moved = await pool.query<{ type_id: string }>(
      "SELECT type_id FROM catalogue.product_label WHERE product_key = '3850000000009'",
    );
    expect(moved.rows).toEqual([{ type_id: "yogurt" }]);
  });

  it("gives Luna and Haiku equal priority below a confirmed pair", async () => {
    await withClient((client) => syncTaxonomy(client));
    const key = "3850000000009";
    const luna = {
      ...label(key, "pears", "luna"),
      model: "gpt-6-luna-xhigh",
      level: 3,
    };

    await load([label(key, "apples")]);
    await load([luna]);
    expect(await labels()).toEqual([key + " pears luna"]);

    await load([label(key, "apples")]);
    expect(await labels()).toEqual([key + " apples haiku"]);

    await load([label(key, "apples", "pair")]);
    await load([luna]);
    expect(await labels()).toEqual([key + " apples pair"]);
  });

  it("keeps a reviewed label over a model's, a pair over one model and any checked label over a local guess, moves an in-store number to its chain key and skips unknown types", async () => {
    await withClient((client) => syncTaxonomy(client));
    await pool.query(`
      INSERT INTO prices.chain (id, code, first_seen) OVERRIDING SYSTEM VALUE VALUES (1, 'konzum', '2026-01-01');
      INSERT INTO prices.product (id, key) OVERRIDING SYSTEM VALUE VALUES (1, '3850000000001'), (2, 'konzum:77');
      INSERT INTO prices.chain_product (chain_id, code, product_id, barcode, first_seen)
      VALUES (1, '1', 1, '3850000000001', '2026-01-01'), (1, '77', 2, ' 2012345678901 ', '2026-01-01');
    `);

    const first = await load([
      label("3850000000001", "apples"),
      label("2012345678901", "bread"),
      label("3850000000002", "no-such-type"),
      label("3850000000009", "pears"),
    ]);

    expect(first).toEqual({
      read: 4,
      unknownType: 1,
      rekeyed: 1,
      withoutProduct: 1,
      written: 3,
    });
    expect(await labels()).toEqual([
      "3850000000001 apples haiku",
      "3850000000009 pears haiku",
      "konzum:77 bread haiku",
    ]);

    await load([label("3850000000009", "apples", "pair")]);
    await load([
      label("3850000000009", "pears", "local"),
      label("3850000000001", "pears", "local"),
      label("3850000000005", "pears", "local"),
    ]);

    expect(await labels()).toEqual([
      "3850000000001 apples haiku",
      "3850000000005 pears local",
      "3850000000009 apples pair",
      "konzum:77 bread haiku",
    ]);
    await load([label("3850000000009", "pears", "haiku")]);
    await load([
      label("3850000000006", "pears", "local"),
      label("3850000000006", "apples", "haiku"),
      label("3850000000007", "pears", "local"),
    ]);
    await load([label("3850000000007", "apples", "decision1")]);
    await load([label("3850000000001", "pears", "owner")]);
    await load([label("3850000000001", "apples", "haiku")]);

    expect(await labels()).toEqual([
      "3850000000001 pears owner",
      "3850000000005 pears local",
      "3850000000006 apples haiku",
      "3850000000007 apples decision1",
      "3850000000009 apples pair",
      "konzum:77 bread haiku",
    ]);
  });
});
