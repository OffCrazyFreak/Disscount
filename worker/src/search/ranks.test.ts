import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { startPricesDatabase } from "../../test/postgres.js";
import { RANKS, typeNamePatterns } from "./ranks.js";
import { titleVariants } from "./variants.js";

let container: StartedPostgreSqlContainer;
let pool: pg.Pool;

beforeAll(async () => {
  ({ container, pool } = await startPricesDatabase());
}, 120_000);

afterAll(async () => {
  await pool?.end();
  await container?.stop();
}, 60_000);

// The rebuild's built rows: key, name as folded, type, aisle, stores and variants; $1 stands for its taxonomy version.
const BUILT = `
  built AS (
    SELECT key, folded_name, type_id, aisle_id, stores, variants::text[], $1::text IS NOT NULL AS unused,
           '{1}'::smallint[] AS chain_ids,
           true AS type_sure
    FROM (VALUES
      ('gf', 'kruh bez glutena 250g', 'bread', 'bakery', 2000, '{bez glutena}'),
      ('rusk', 'mestemacher trajni 500g', 'bread', 'bakery', 1900, '{}'),
      ('loaf', 'kruh polubijeli 500g', 'bread', 'bakery', 900, '{@sauce:senf}'),
      ('rye', 'kruh razeni 400g', 'bread', 'bakery', 300, '{}'),
      ('roll', 'pecivo kajzerica', 'rolls-pastries-savory', 'bakery', 50, '{}'))
      AS v(key, folded_name, type_id, aisle_id, stores, variants)),`;

describe("category order", { timeout: 120_000 }, () => {
  it("puts names that say the type first, special variants last, then most stores, and lets an aisle take turns", async () => {
    const { types, patterns } = typeNamePatterns();
    const result = await pool.query<{
      key: string;
      type_rank: string;
      aisle_rank: string;
    }>(
      `WITH ${BUILT} ${RANKS} SELECT key, type_rank, aisle_rank FROM aisled ORDER BY aisle_rank`,
      ["unused", types, patterns],
    );

    expect(result.rows.map(({ key }) => key)).toEqual([
      "loaf",
      "roll",
      "rye",
      "rusk",
      "gf",
    ]);
    expect(result.rows.map(({ type_rank }) => Number(type_rank))).toEqual([
      1, 1, 2, 3, 4,
    ]);
    // The backend shows the last aisle rank as the aisle's product count.
    expect(result.rows.map(({ aisle_rank }) => Number(aisle_rank))).toEqual([
      1, 2, 3, 4, 5,
    ]);
  });

  it("names no type by a word under 3 letters, and finds a special variant at a word start only", async () => {
    const { types, patterns } = typeNamePatterns();

    expect(patterns[types.indexOf("candy-gum")]).not.toMatch(
      /\|m\||\(m\||\|m\)/,
    );

    const result = await pool.query<{ found: string[] }>(
      `SELECT ARRAY(SELECT variant FROM (${titleVariants("v.name")}) AS evidence
          WHERE NOT contradicts ORDER BY variant) AS found
       FROM (VALUES ('mlijeko bez laktoze 1l'), ('proteinski kruh vegan'), ('glutenski'), ('kruh gluteen free')) AS v(name)`,
    );

    expect(result.rows.map(({ found }) => found)).toEqual([
      ["bez laktoz"],
      ["protein", "vegan"],
      [],
      ["bez glutena"],
    ]);
  });
});
