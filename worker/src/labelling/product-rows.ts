import type { IProductRow } from "./text.js";

export interface IKeyedRow extends IProductRow {
  key: string;
  chainCount: number;
}

/**
 * What the model reads for each product, one row per product: every current chain's name, a brand, the chains'
 * categories and their codes. Callers add their WHERE and end with `GROUP BY p.id`.
 */
export const PRODUCT_ROWS = `
  SELECT p.key, coalesce(array_agg(DISTINCT cp.name) FILTER (WHERE cp.name IS NOT NULL), '{}') AS names,
         min(cp.brand) AS brand,
         array_agg(DISTINCT cp.category) FILTER (WHERE cp.category IS NOT NULL) AS "chainCategories",
         string_agg(DISTINCT c.code, ',') AS chains, count(DISTINCT cp.chain_id)::int AS "chainCount",
         max(cp.first_seen) AS newest
  FROM prices.product p
  JOIN prices.chain_product cp ON cp.product_id = p.id AND cp.replaced_on IS NULL
  JOIN prices.chain c ON c.id = cp.chain_id`;

// The labelling run kept four categories per product.
export function trimmed<T extends IKeyedRow>(row: T): T {
  return { ...row, chainCategories: row.chainCategories?.slice(0, 4) ?? [] };
}
