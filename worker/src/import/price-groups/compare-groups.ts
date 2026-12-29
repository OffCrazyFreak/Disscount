import { join } from "node:path";

import type { DuckDBConnection } from "@duckdb/node-api";
import type pg from "pg";

import { copyFileIn } from "../../db/copy.js";
import { log } from "../../log.js";
import { quote } from "../sql.js";

import { CHANGED_PRODUCTS } from "./collect-groups.js";

// A slice of the products per import, besides the changed ones, so a week of imports compares every product.
const SLICES = 7;
const MAX_EXAMPLES = 5;

const IS_CHECKED = `(chain_product_id % ${SLICES} = $1 OR chain_product_id IN (SELECT cp FROM checked_product))`;

const COMPARE = `
  WITH old AS (
    SELECT chain_product_id, price_cents, coalesce(special_cents, 0) AS special_cents,
           array_agg(store_id ORDER BY store_id) AS store_ids
    FROM prices.current_price
    WHERE available IS DISTINCT FROM false AND ${IS_CHECKED}
    GROUP BY 1, 2, 3),
  compared AS (
    SELECT chain_product_id, price_cents, special_cents, o.store_ids IS DISTINCT FROM g.store_ids AS differs
    FROM old o
    FULL JOIN (SELECT * FROM prices.price_group WHERE ${IS_CHECKED}) g
      USING (chain_product_id, price_cents, special_cents))
  SELECT count(DISTINCT chain_product_id)::int AS products,
         (count(*) FILTER (WHERE differs))::int AS differences,
         ARRAY(SELECT concat_ws(' ', chain_product_id, price_cents, special_cents)
               FROM compared WHERE differs LIMIT ${MAX_EXAMPLES}) AS examples
  FROM compared`;

interface IComparison {
  products: number;
  differences: number;
  examples: string[];
}

async function nextSlice(client: pg.PoolClient) {
  const result = await client.query<{ slice: number }>(
    "SELECT slice FROM prices.price_group_check ORDER BY checked_at DESC LIMIT 1",
  );
  const last = result.rows[0]?.slice ?? -1;

  return (last + 1) % SLICES;
}

async function compare(client: pg.PoolClient, path: string, version: string) {
  await client.query(
    "CREATE TEMP TABLE checked_product (cp integer) ON COMMIT DROP",
  );
  await copyFileIn(client, "checked_product", ["cp"], path);

  const slice = await nextSlice(client);
  const result = await client.query<IComparison>(COMPARE, [slice]);
  const { products, differences, examples } = result.rows[0]!;

  await client.query(
    `INSERT INTO prices.price_group_check (checked_at, version, slice, products, differences)
     VALUES (clock_timestamp(), $1, $2, $3, $4)`,
    [version, slice, products, differences],
  );

  return { slice, products, differences, examples };
}

/**
 * Compares the groups an import just wrote with the store prices it wrote beside them, until the app reads only the
 * groups (#997). The day is already committed, so neither a difference nor a failure here fails the import.
 */
export async function compareGroups(
  client: pg.PoolClient,
  duck: DuckDBConnection,
  tmpDir: string,
  version: string,
) {
  const path = join(tmpDir, "checked-products.csv");

  try {
    await duck.run(
      `COPY (${CHANGED_PRODUCTS}) TO ${quote(path)} (FORMAT csv, HEADER true)`,
    );
    await client.query("BEGIN");

    const { examples, ...counts } = await compare(client, path, version);

    await client.query("COMMIT");

    if (counts.differences > 0) {
      log.error("price groups differ from the store prices", {
        ...counts,
        examples,
      });
    } else {
      log.info("price groups match the store prices", counts);
    }
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    log.error("price groups not compared", { error: String(error) });
  }
}
