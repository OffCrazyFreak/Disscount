import type pg from "pg";

import type { IProductRow } from "./text.js";

export interface IKeyedRow extends IProductRow {
  key: string;
  chainCount: number;
}

// The labelling run's rows: a product's most common name first, at most five names and four categories.
const COLUMNS = `
  p.key,
  coalesce((SELECT array_agg(name ORDER BY n DESC, name) FROM (
     SELECT cp.name, count(*) AS n FROM prices.chain_product cp
     WHERE cp.product_id = p.id AND cp.replaced_on IS NULL AND cp.name IS NOT NULL
     GROUP BY cp.name ORDER BY n DESC, cp.name LIMIT 5) AS names), '{}') AS names,
  (SELECT cp.brand FROM prices.chain_product cp
   WHERE cp.product_id = p.id AND cp.replaced_on IS NULL AND cp.brand IS NOT NULL
   GROUP BY cp.brand ORDER BY count(*) DESC, cp.brand LIMIT 1) AS brand,
  coalesce((SELECT array_agg(category ORDER BY n DESC, category) FROM (
     SELECT cp.category, count(*) AS n FROM prices.chain_product cp
     WHERE cp.product_id = p.id AND cp.replaced_on IS NULL AND cp.category IS NOT NULL
     GROUP BY cp.category ORDER BY n DESC, cp.category LIMIT 4) AS categories), '{}') AS "chainCategories",
  (SELECT string_agg(DISTINCT c.code, ',') FROM prices.chain_product cp JOIN prices.chain c ON c.id = cp.chain_id
   WHERE cp.product_id = p.id AND cp.replaced_on IS NULL) AS chains,
  (SELECT count(DISTINCT cp.chain_id)::int FROM prices.chain_product cp
   WHERE cp.product_id = p.id AND cp.replaced_on IS NULL) AS "chainCount"`;

/**
 * The model's input for the products a query picks. `picked` selects `id` (a `prices.product` id) and `position`, and
 * may add columns, which come back with each row.
 */
export async function productRows<T extends IKeyedRow>(
  db: pg.Pool | pg.PoolClient,
  picked: string,
  values: unknown[],
) {
  const result = await db.query<T>(
    `WITH picked AS (${picked})
     SELECT picked.*, ${COLUMNS}
     FROM picked JOIN prices.product p ON p.id = picked.id
     ORDER BY picked.position`,
    values,
  );

  return result.rows;
}

/** Products sold in more chains first, then the newest, as `position` over the products a WHERE clause keeps. */
export const MOST_CHAINS_FIRST = `row_number() OVER (ORDER BY count(DISTINCT cp.chain_id) DESC, max(cp.first_seen) DESC, p.key)`;
