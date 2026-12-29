import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { startPricesDatabase } from "../../test/postgres.js";

import { linkSwitches } from "./link-switches.js";
import { syncLinks, type Verdict } from "./links.js";

const A = "3850000000015";
const B = "3850000000022";
const C = "3850000000039";

let container: StartedPostgreSqlContainer;
let pool: pg.Pool;

beforeAll(async () => {
  ({ container, pool } = await startPricesDatabase());
}, 120_000);

afterAll(async () => {
  await pool?.end();
  await container?.stop();
}, 60_000);

// Konzum's code 10 leaves barcode A for B on 2026-12-15, at the same name and price.
beforeEach(async () => {
  await pool.query(`
    TRUNCATE catalogue.product_link, prices.chain_price_history, prices.chain_product, prices.product, prices.chain CASCADE;
    INSERT INTO prices.chain (id, code, first_seen) OVERRIDING SYSTEM VALUE VALUES
      (1, 'konzum', '2026-01-01'), (2, 'spar', '2026-01-01'), (3, 'roto', '2026-01-01');
    INSERT INTO prices.product (id, key) OVERRIDING SYSTEM VALUE VALUES (1, '${A}'), (2, '${B}'), (3, '${C}');
    INSERT INTO prices.chain_product (id, chain_id, code, product_id, name, first_seen, replaced_on)
      OVERRIDING SYSTEM VALUE VALUES
      (101, 1, '10', 1, 'MLIJEKO 1L', '2026-01-01', '2026-12-15'),
      (102, 1, '10', 2, 'Mlijeko 1 l', '2026-12-15', NULL);
    INSERT INTO prices.chain_price_history (chain_product_id, data_date, avg_cents, min_cents, max_cents, stores) VALUES
      (101, '2026-12-01', 100, 100, 100, 5), (101, '2026-12-15', NULL, NULL, NULL, 0),
      (102, '2026-12-15', 100, 100, 100, 5);`);
});

// Then the same code leaves B for C on 2026-12-22.
async function switchToC() {
  await pool.query(`
    UPDATE prices.chain_product SET replaced_on = '2026-12-22' WHERE id = 102;
    INSERT INTO prices.chain_product (id, chain_id, code, product_id, name, first_seen) OVERRIDING SYSTEM VALUE
      VALUES (103, 1, '10', 3, 'MLIJEKO 1L', '2026-12-22');
    INSERT INTO prices.chain_price_history (chain_product_id, data_date, avg_cents, min_cents, max_cents, stores)
      VALUES (102, '2026-12-22', NULL, NULL, NULL, 0), (103, '2026-12-22', 100, 100, 100, 5);`);
}

async function link(verdicts: Verdict[] = []): Promise<number> {
  const client = await pool.connect();

  try {
    return await linkSwitches(client, verdicts);
  } finally {
    client.release();
  }
}

async function links(): Promise<string[]> {
  const { rows } = await pool.query<{ row: string }>(
    "SELECT member_key || ' ' || product_key AS row FROM catalogue.current_link ORDER BY 1",
  );

  return rows.map(({ row }) => row);
}

function verdict(change: Pick<Verdict, "member" | "product" | "verdict">) {
  return {
    ...change,
    method: "builder" as const,
    score: null,
    fromDay: "2026-12-12",
    note: null,
  };
}

describe("linkSwitches", () => {
  it("links the old barcode to the new one once, marks it as the rule's and makes search rebuild", async () => {
    await pool.query("UPDATE prices.search_state SET rebuilt_at = now()");

    expect(await link()).toBe(1);
    expect(await link()).toBe(0);
    expect(await links()).toEqual([`${A} ${B}`]);

    const { rows } = await pool.query(
      `SELECT method, from_day::text, (SELECT rebuilt_at = '-infinity' FROM prices.search_state) AS stale
       FROM catalogue.product_link`,
    );

    expect(rows).toEqual([
      { method: "rule", from_day: "2026-12-15", stale: true },
    ]);
  });

  it("joins every barcode to the newest when one import brings two switches", async () => {
    await switchToC();

    expect(await link()).toBe(3);
    expect(await links()).toEqual([`${A} ${C}`, `${B} ${C}`]);
  });

  it("joins the next barcode after the code went back to its first one", async () => {
    await link();
    await pool.query(`
      UPDATE prices.chain_product SET replaced_on = '2026-12-18' WHERE id = 102;
      INSERT INTO prices.chain_product (id, chain_id, code, product_id, name, first_seen)
        OVERRIDING SYSTEM VALUE VALUES (103, 1, '10', 3, 'MLIJEKO 1L', '2026-12-22');
      INSERT INTO prices.chain_price_history (chain_product_id, data_date, avg_cents, min_cents, max_cents, stores) VALUES
        (102, '2026-12-18', NULL, NULL, NULL, 0), (101, '2026-12-18', 100, 100, 100, 5),
        (101, '2026-12-22', NULL, NULL, NULL, 0), (103, '2026-12-22', 100, 100, 100, 5);`);

    expect(await link()).toBe(2);
    expect(await links()).toEqual([`${A} ${C}`, `${B} ${C}`]);
  });

  it("moves the whole group when the product changes barcode again", async () => {
    await link();
    await switchToC();

    expect(await link()).toBe(2);
    expect(await links()).toEqual([`${A} ${C}`, `${B} ${C}`]);

    const client = await pool.connect();

    try {
      expect(
        await syncLinks(client, [
          verdict({ member: A, product: B, verdict: "same" }),
        ]),
      ).toEqual({ linked: 0, ended: 0, blocked: [] });
    } finally {
      client.release();
    }
  });

  it("never links a pair the reviewed file calls apart", async () => {
    const apart = verdict({ member: B, product: A, verdict: "apart" });

    expect(await link([apart])).toBe(0);
  });

  it.each([
    [
      "the price moved with the barcode",
      "UPDATE prices.chain_price_history SET avg_cents = 110 WHERE chain_product_id = 102",
    ],
    [
      "the new price starts on another day",
      "UPDATE prices.chain_price_history SET data_date = '2026-12-16' WHERE chain_product_id = 102",
    ],
    [
      "another chain sold the old barcode",
      `INSERT INTO prices.chain_product (chain_id, code, product_id, name, first_seen) VALUES (2, '77', 1, 'MLIJEKO', '2026-01-01')`,
    ],
    [
      "the chain sells the new barcode under another name too",
      `INSERT INTO prices.chain_product (chain_id, code, product_id, name, first_seen) VALUES (1, '11', 2, 'KAVA', '2026-01-01')`,
    ],
    [
      "one other chain gives the new barcode another size",
      `INSERT INTO prices.chain_product (chain_id, code, product_id, name, first_seen, size_amount, size_unit)
       VALUES (2, '77', 2, 'MLIJEKO 1L', '2026-01-01', 1, 'l'), (3, '78', 2, 'MLIJEKO', '2026-01-01', 0.75, 'l')`,
    ],
    [
      "the code had more than three barcodes",
      `INSERT INTO prices.product (id, key) OVERRIDING SYSTEM VALUE VALUES (4, 'x:4');
       INSERT INTO prices.chain_product (chain_id, code, product_id, first_seen, replaced_on)
       VALUES (1, '10', 3, '2026-01-01', '2026-02-01'), (1, '10', 4, '2026-01-01', '2026-03-01')`,
    ],
    [
      "the chain is Roto, whose old names cannot be trusted",
      "UPDATE prices.chain_product SET chain_id = 3",
    ],
  ])("leaves a switch alone when %s", async (_, change) => {
    await pool.query(change);

    expect(await link()).toBe(0);
  });
});
