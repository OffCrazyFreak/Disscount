import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { startPricesDatabase } from "../../test/postgres.js";
import { syncTaxonomy } from "../catalogue/taxonomy.js";
import { rankCategories } from "./ranks.js";
import { variantPattern } from "./variants.js";

let container: StartedPostgreSqlContainer;
let pool: pg.Pool;

beforeAll(async () => {
  ({ container, pool } = await startPricesDatabase());
  const client = await pool.connect();
  await syncTaxonomy(client);
  client.release();
}, 120_000);

afterAll(async () => {
  await pool?.end();
  await container?.stop();
}, 60_000);

async function addProducts(
  rows: [
    key: string,
    name: string,
    type: string,
    stores: number,
    variants?: string[],
  ][],
) {
  for (const [key, name, type, stores, variants = []] of rows) {
    await pool.query(
      `INSERT INTO prices.search_product (key, name, type_id, aisle_id, type_sure, variants, chain_ids, stores,
         min_cents, folded_name, document)
       SELECT $1, $2, t.id, t.aisle_id, true, $5, '{1}', $4, 100, lower($2), ''::tsvector
       FROM catalogue.product_type t WHERE t.id = $3`,
      [key, name, type, stores, variants],
    );
  }
}

async function order(column: "type_rank" | "aisle_rank", where: string) {
  const result = await pool.query<{ key: string }>(
    `SELECT key FROM prices.search_product WHERE ${where} ORDER BY ${column}`,
  );

  return result.rows.map(({ key }) => key);
}

describe("category order", { timeout: 120_000 }, () => {
  it("puts names that say the type first, special variants last, then most stores, and lets an aisle take turns", async () => {
    await addProducts([
      ["gf", "kruh bez glutena 250g", "bread", 2000, ["bez glu"]],
      ["rusk", "mestemacher trajni 500g", "bread", 1900],
      ["loaf", "kruh polubijeli 500g", "bread", 900],
      ["rye", "kruh razeni 400g", "bread", 300],
      ["roll", "pecivo kajzerica", "rolls-pastries-savory", 50],
    ]);

    const client = await pool.connect();
    await rankCategories(client);
    client.release();

    expect(await order("type_rank", "type_id = 'bread'")).toEqual([
      "loaf",
      "rye",
      "rusk",
      "gf",
    ]);
    expect(await order("aisle_rank", "aisle_id = 'bakery'")).toEqual([
      "loaf",
      "roll",
      "rye",
      "rusk",
      "gf",
    ]);
  });

  it("finds a special variant at a word start only", async () => {
    const result = await pool.query<{ found: string[] }>(
      `SELECT ARRAY(SELECT m[1] FROM regexp_matches(name, $1, 'g') AS m) AS found
       FROM (VALUES ('mlijeko bez laktoze 1l'), ('proteinski kruh vegan'), ('glutenski')) AS v(name)`,
      [variantPattern()],
    );

    expect(result.rows.map(({ found }) => found)).toEqual([
      ["bez laktoz"],
      ["protein", "vegan"],
      ["gluten"],
    ]);
  });
});
