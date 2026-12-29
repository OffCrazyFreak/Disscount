import type pg from "pg";

/** After a test wrote prices.current_price by hand: price_group follows it, as an import writes both. */
export async function groupPrices(pool: pg.Pool) {
  await pool.query(`
    DELETE FROM prices.price_group;
    INSERT INTO prices.price_group (chain_product_id, price_cents, special_cents, store_ids)
    SELECT chain_product_id, price_cents, coalesce(special_cents, 0), array_agg(store_id ORDER BY store_id)
    FROM prices.current_price WHERE available IS DISTINCT FROM false
    GROUP BY 1, 2, 3`);
}
