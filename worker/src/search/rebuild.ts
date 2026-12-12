import type pg from "pg";

import { TAXONOMY } from "../catalogue/taxonomy.js";
import { log } from "../log.js";

// Lower case without diacritics, as the backend folds a query (pingai.price.SearchFolding).
function foldSql(column: string): string {
  return `translate(lower(${column}), 'čćđšžäöüßéèêëáàâíìîóòôúùûñ', 'ccdszaousseeeeaaaiiiooouuun')`;
}

const REBUILD = `
  WITH priced AS (
    SELECT cp.product_id, cp.chain_id, cp.name, cp.brand,
           min(least(a.price_cents, coalesce(nullif(a.special_cents, 0), a.price_cents))) AS cents, count(*) AS stores
    FROM prices.chain_product cp
    JOIN prices.current_price a ON a.chain_product_id = cp.id
    WHERE cp.replaced_on IS NULL AND a.available IS DISTINCT FROM false
    GROUP BY cp.product_id, cp.chain_id, cp.name, cp.brand),
  keyed AS (
    SELECT coalesce(l.product_key, p.key) AS key, priced.*
    FROM priced
    JOIN prices.product p ON p.id = priced.product_id
    LEFT JOIN catalogue.current_link l ON l.member_key = p.key),
  products AS (
    SELECT key,
           -- The longest chain name with diacritics, since Spar cuts names at 30 characters and Plodine drops them.
           (array_agg(name ORDER BY name ~ '[čćđšžČĆĐŠŽ]' DESC, length(name) DESC, name) FILTER (WHERE name IS NOT NULL))[1]
             AS name,
           mode() WITHIN GROUP (ORDER BY brand) AS brand,
           array_agg(DISTINCT chain_id ORDER BY chain_id) AS chain_ids,
           sum(stores)::integer AS stores,
           min(cents) AS min_cents,
           string_agg(DISTINCT coalesce(name, '') || ' ' || coalesce(brand, ''), ' ') AS words
    FROM keyed GROUP BY key)
  INSERT INTO prices.search_product
    (key, name, brand, type_id, aisle_id, chain_ids, stores, min_cents, folded_name, document)
  SELECT p.key, p.name, p.brand, l.type_id, t.aisle_id, p.chain_ids, p.stores, p.min_cents, ${foldSql("p.name")},
         to_tsvector('simple', ${foldSql("p.words || ' ' || coalesce(t.name_hr, '')")})
  FROM products p
  LEFT JOIN catalogue.product_label l ON l.product_key = p.key AND l.taxonomy_version = $1
  LEFT JOIN catalogue.product_type t ON t.id = l.type_id
  WHERE p.name IS NOT NULL`;

// Words of 3 or more letters, so the typo fix never maps a query word onto a size or a code.
const WORDS = `
  INSERT INTO prices.search_word (word, products)
  SELECT word, ndoc FROM ts_stat('SELECT document FROM prices.search_product')
  WHERE word ~ '^[a-z]{3,}$'`;

/**
 * Rebuilds the search table from current prices, product links and type labels (price platform plan, step 5 D) in one
 * transaction, so searches read the old rows until it commits.
 */
async function rebuildSearch(
  client: pg.PoolClient,
): Promise<{ products: number; words: number }> {
  await client.query("BEGIN");

  try {
    await client.query("DELETE FROM prices.search_product");
    await client.query("DELETE FROM prices.search_word");

    const products = await client.query(REBUILD, [TAXONOMY.version]);
    const words = await client.query(WORDS);

    await client.query("COMMIT");

    return { products: products.rowCount ?? 0, words: words.rowCount ?? 0 };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

/** Rebuilds the search table after new prices; a failure is logged, since the prices are already in. */
export async function refreshSearch(pool: pg.Pool): Promise<void> {
  const client = await pool.connect();
  const started = Date.now();

  try {
    log.info("search rebuilt", {
      ...(await rebuildSearch(client)),
      seconds: Math.round((Date.now() - started) / 1000),
    });
  } catch (error) {
    log.error("search not rebuilt", { error: String(error) });
  } finally {
    client.release();
  }
}
