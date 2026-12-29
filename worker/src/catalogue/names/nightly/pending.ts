import type pg from "pg";

import { waitForRunLock } from "../../../db/run-lock.js";

import type { IStoreRow } from "./prompt.js";

export interface IPendingProduct {
  key: string;
  source_hash: string;
  original_name: string;
  original_brand: string | null;
  rule_size: string;
  variants: IStoreRow[];
}

// A product counts as new for a week, so one skipped on a busy day is still taken.
const NEW_DAYS = 7;

/**
 * New products, and ones whose store text, title or brand changed since they were named; most chains first. The
 * older unnamed catalogue is left to the release loads. The title and brand are those the search rebuild matches on.
 */
export async function pendingProducts(
  pool: pg.Pool,
  today: string,
  limit: number,
) {
  // Waits out an import and its rebuild, so a pack size from before the import never meets store text from after it.
  const lock = await waitForRunLock(pool);
  let client: pg.PoolClient | undefined;

  try {
    client = await pool.connect();
    await client.query("BEGIN");

    // It reads the whole catalogue, and at the pool's 64 MB a search rebuild got Postgres killed (PRICE-WORKER.md).
    await client.query("SET LOCAL work_mem = '16MB'");
    await client.query("SET LOCAL hash_mem_multiplier = 1");

    const result = await client.query<IPendingProduct>(
      `WITH named AS (
       SELECT product_key, source_hash, original_name, original_brand FROM catalogue.published_name
       UNION
       SELECT c.product_key, c.source_hash, c.original_name, c.original_brand FROM catalogue.product_name_candidate c
       JOIN catalogue.product_name_batch b USING (batch_id) WHERE b.active),
     fresh AS (
       SELECT p.key FROM prices.product p JOIN prices.chain_product cp ON cp.product_id = p.id
       GROUP BY p.key HAVING min(cp.first_seen) >= $1::date - ${NEW_DAYS}),
     searched AS (
       SELECT key, chain_ids, stores, size_amount, size_unit, coalesce(store_name, name) AS original_name,
              CASE WHEN store_name IS NOT NULL OR brand_labelled THEN store_brand ELSE brand END AS original_brand
       FROM prices.search_product),
     picked AS (
       SELECT s.key, i.source_hash, s.original_name, s.original_brand,
              coalesce(trim_scale(s.size_amount) || ' ' || s.size_unit, '') AS rule_size,
              cardinality(s.chain_ids) AS chains, s.stores
       FROM searched s
       JOIN catalogue.product_name_inputs i ON i.product_key = s.key
       WHERE NOT EXISTS (SELECT FROM named n WHERE n.product_key = s.key AND n.source_hash = i.source_hash
           AND n.original_name = s.original_name AND n.original_brand IS NOT DISTINCT FROM s.original_brand)
         AND (s.key IN (SELECT key FROM fresh) OR s.key IN (SELECT product_key FROM named))
       ORDER BY chains DESC, s.stores DESC, s.key
       LIMIT $2)
     SELECT k.key, k.source_hash, k.original_name, k.original_brand, k.rule_size,
            jsonb_agg(jsonb_build_object('chain', c.code, 'name', cp.name, 'brand', cp.brand,
                      'unit', cp.unit, 'quantity', cp.quantity) ORDER BY c.code, cp.code) AS variants
     FROM picked k
     JOIN prices.product p ON p.key = k.key
     JOIN prices.chain_product cp ON cp.product_id = p.id AND cp.replaced_on IS NULL
     JOIN prices.chain c ON c.id = cp.chain_id
     GROUP BY k.key, k.source_hash, k.original_name, k.original_brand, k.rule_size, k.chains, k.stores
     ORDER BY k.chains DESC, k.stores DESC, k.key`,
      [today, limit],
    );

    await client.query("COMMIT");

    return result.rows;
  } catch (error) {
    await client?.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client?.release();
    await lock.release();
  }
}
