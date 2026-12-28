import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { groupPrices } from "../../test/group-prices.js";
import { startPricesDatabase } from "../../test/postgres.js";

import { linkTwins } from "./link-twins.js";
import type { Verdict } from "./links.js";

const OLD = "3850000000015";
const NEW = "3850000000022";
const OTHER = "3850000000039";

let container: StartedPostgreSqlContainer;
let pool: pg.Pool;

beforeAll(async () => {
  ({ container, pool } = await startPricesDatabase());
}, 120_000);

afterAll(async () => {
  await pool?.end();
  await container?.stop();
}, 60_000);

// Chains 1 and 2 moved their code 10 from the old barcode to the new one, and chain 3 still sells the old one.
beforeEach(async () => {
  await pool.query(`
    TRUNCATE catalogue.product_link, prices.price_group, prices.price_group_state, prices.price_group_check, prices.current_price, prices.chain_product, prices.product, prices.store, prices.chain CASCADE;
    INSERT INTO prices.chain (id, code, first_seen) OVERRIDING SYSTEM VALUE VALUES
      (1, 'konzum', '2026-01-01'), (2, 'spar', '2026-01-01'), (3, 'plodine', '2026-01-01');
    INSERT INTO prices.product (id, key) OVERRIDING SYSTEM VALUE VALUES (1, '${OLD}'), (2, '${NEW}'), (3, '${OTHER}');
    INSERT INTO prices.chain_product (id, chain_id, code, product_id, name, first_seen, replaced_on) OVERRIDING SYSTEM VALUE VALUES
      (101, 1, '10', 1, 'GEL ZA KOSU 150 ml', '2026-01-01', '2026-06-01'),
      (102, 1, '10', 2, 'GEL ZA KOSU 150 ml', '2026-06-01', NULL),
      (103, 2, '10', 1, 'GEL ZA KOSU 150ML', '2026-01-01', '2026-08-01'),
      (104, 2, '10', 2, 'GEL ZA KOSU 150ML', '2026-08-01', NULL),
      (105, 3, '10', 1, 'Gel za kosu 150 ml', '2026-01-01', NULL);
    INSERT INTO prices.store (id, chain_id, code, first_seen) OVERRIDING SYSTEM VALUE
      SELECT id, id, 'S', '2026-01-01' FROM prices.chain;
    INSERT INTO prices.current_price (chain_product_id, store_id, price_cents, changed_on)
      SELECT id, chain_id, 299, '2026-12-01' FROM prices.chain_product WHERE replaced_on IS NULL;`);
});

async function link(verdicts: Verdict[] = []): Promise<string[]> {
  await groupPrices(pool);

  const client = await pool.connect();

  try {
    await linkTwins(client, verdicts);
  } finally {
    client.release();
  }

  const { rows } = await pool.query<{ row: string }>(
    "SELECT member_key || ' ' || product_key AS row FROM catalogue.current_link ORDER BY 1",
  );

  return rows.map(({ row }) => row);
}

describe("linkTwins", () => {
  it("joins two barcodes sold side by side once 2 chains moved to the new one, and only once", async () => {
    expect(await link()).toEqual([`${OLD} ${NEW}`]);
    expect(await link()).toEqual([`${OLD} ${NEW}`]);

    const { rows } = await pool.query(
      "SELECT method, from_day::text FROM catalogue.product_link",
    );

    expect(rows).toEqual([{ method: "rule", from_day: "2026-08-01" }]);
  });

  it("waits while the price groups miss the newest import", async () => {
    await pool.query(
      "INSERT INTO prices.archive_version (data_date, updated, size, imported_at, chains) VALUES ('2026-12-01', '2026-12-01 09:00Z', 1, now(), '[]')",
    );

    try {
      expect(await link()).toEqual([]);
    } finally {
      await pool.query("DELETE FROM prices.archive_version");
    }

    expect(await link()).toEqual([`${OLD} ${NEW}`]);
  });

  it("follows the way more chains moved when some went back", async () => {
    await pool.query(`
      INSERT INTO prices.chain (id, code, first_seen) OVERRIDING SYSTEM VALUE VALUES (4, 'ktc', '2026-01-01'), (5, 'metro', '2026-01-01'), (6, 'bipa', '2026-01-01');
      INSERT INTO prices.chain_product (chain_id, code, product_id, name, first_seen, replaced_on)
        SELECT id, '10', 2, 'GEL ZA KOSU 150 ml', '2026-01-01', '2026-09-01' FROM prices.chain WHERE id > 3;
      INSERT INTO prices.chain_product (id, chain_id, code, product_id, name, first_seen) OVERRIDING SYSTEM VALUE
        SELECT 200 + id, id, '10', 1, 'GEL ZA KOSU 150 ml', '2026-09-01' FROM prices.chain WHERE id > 3;`);

    expect(await link()).toEqual([`${NEW} ${OLD}`]);
  });

  it("joins them when a chain that moved still sells both under the same name", async () => {
    await pool.query(`
      INSERT INTO prices.chain_product (id, chain_id, code, product_id, name, first_seen) OVERRIDING SYSTEM VALUE
        VALUES (106, 1, '11', 1, 'GEL ZA KOSU 150 ml', '2026-06-01');
      INSERT INTO prices.current_price (chain_product_id, store_id, price_cents, changed_on) VALUES (106, 1, 299, '2026-12-01')`);

    expect(await link()).toEqual([`${OLD} ${NEW}`]);
  });

  it("leaves a barcode that already belongs to another one where it is", async () => {
    await pool.query(
      `INSERT INTO catalogue.product_link (member_key, product_key, method, from_day) VALUES ('${OLD}', '${OTHER}', 'owner', '2026-05-01')`,
    );

    expect(await link()).toEqual([`${OLD} ${OTHER}`]);
  });

  it("never joins a pair the reviewed file calls apart", async () => {
    expect(
      await link([
        {
          member: OLD,
          product: NEW,
          verdict: "apart",
          method: "builder",
          score: null,
          fromDay: "2026-12-23",
          note: null,
        },
      ]),
    ).toEqual([]);
  });

  it.each([
    [
      "only one chain moved",
      "DELETE FROM prices.current_price WHERE chain_product_id = 104; DELETE FROM prices.chain_product WHERE id = 104",
    ],
    [
      "nobody sells the old barcode any more",
      "DELETE FROM prices.current_price WHERE chain_product_id = 105",
    ],
    [
      "no store has the old barcode available",
      "UPDATE prices.current_price SET available = false WHERE chain_product_id = 105",
    ],
    [
      "the names give another size",
      "UPDATE prices.chain_product SET name = 'GEL ZA KOSU 250 ml' WHERE id = 105",
    ],
    [
      "the new barcode is a case",
      "UPDATE prices.product SET key = '13850000000029' WHERE id = 2",
    ],
    [
      "the old barcode also split into another one",
      `INSERT INTO prices.chain (id, code, first_seen) OVERRIDING SYSTEM VALUE VALUES (4, 'ktc', '2026-01-01'), (5, 'metro', '2026-01-01');
       INSERT INTO prices.chain_product (chain_id, code, product_id, name, first_seen, replaced_on)
         SELECT id, '10', 1, 'GEL ZA KOSU 150 ml', '2026-01-01', '2026-09-01' FROM prices.chain WHERE id > 3;
       INSERT INTO prices.chain_product (id, chain_id, code, product_id, name, first_seen) OVERRIDING SYSTEM VALUE
         SELECT 200 + id, id, '10', 3, 'GEL ZA KOSU 150 ml', '2026-09-01' FROM prices.chain WHERE id > 3;
       INSERT INTO prices.store (id, chain_id, code, first_seen) OVERRIDING SYSTEM VALUE SELECT id, id, 'S', '2026-01-01' FROM prices.chain WHERE id > 3;
       INSERT INTO prices.current_price (chain_product_id, store_id, price_cents, changed_on) SELECT id, chain_id, 299, '2026-12-01' FROM prices.chain_product WHERE id > 200`,
    ],
  ])("leaves them apart when %s", async (_, change) => {
    await pool.query(change);

    expect(await link()).toEqual([]);
  });
});
