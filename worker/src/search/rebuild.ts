import { createHash } from "node:crypto";

import type pg from "pg";

import { agrees, titleMeasure } from "../catalogue/names/choose-size.js";
import { sizeFromColumns } from "../catalogue/names/column-size.js";
import {
  BRAND_ONLY_PREFIX,
  CURRENT_NAMES,
} from "../catalogue/names/release/brand-only.js";
import { reviewedTeaWeight } from "../catalogue/names/reviewed-listings.js";
import { SIZE_VERSION } from "../catalogue/names/size-products.js";
import { isInstalled, TAXONOMY, type Taxonomy } from "../catalogue/taxonomy.js";
import { groupsAreBehind } from "../import/price-groups/group-state.js";
import { inTransaction } from "../db/transaction.js";
import { log } from "../log.js";
import { foldSql } from "./fold.js";
import { RANKS, typeNamePatterns } from "./ranks.js";
import { hasPairsSql, keepsDetails } from "./title-facts.js";
import { disputedPattern, titleVariants } from "./variants.js";

// Words only, one space apart, as the backend splits a query, so "2,8%" meets "2 8".
function foldedWords(column: string) {
  return `btrim(regexp_replace(${foldSql(column)}, '[^a-z0-9]+', ' ', 'g'))`;
}
const FOLDED_NAME = foldedWords("coalesce(p.name, p.key)");

// The brand column may name an importer, so a company's label needs the store title's word for it.
function inTitle(column: string) {
  return `p.name IS NOT NULL AND position(' ' || ${foldedWords(column)} || ' ' IN ' ' || ${FOLDED_NAME} || ' ') > 0`;
}
const LABEL_IN_TITLE = inTitle("bl.label");
const FITTING_LABEL = `CASE WHEN NOT bl.only_in_title OR ${LABEL_IN_TITLE} THEN bl.label END`;
// The stores list three different suppliers for this reviewed sugar title.
const SUGAR_TITLE =
  "p.key = '8594000235132' AND p.name IS NOT NULL AND p.name = 'Tereos bijeli kristal šećer, 25 kg'";
const REVIEWED_SUGAR = `${SUGAR_TITLE} AND n.brand IS NULL`;
const SHOWN_BRAND = `CASE WHEN ${REVIEWED_SUGAR} THEN 'Tereos' WHEN bl.brand IS NULL THEN coalesce(n.brand, p.brand) ELSE ${FITTING_LABEL} END`;
const TITLE_VARIANTS = titleVariants(foldSql("titles.name"));
const FOLDED_WORDS = `regexp_replace(${foldSql(`concat_ws(' ', p.words, t.name_hr, n.name, n.brand, ${FITTING_LABEL})`)}, '[^a-z0-9]+', ' ', 'g')`;

// Split the same way, since the parser keeps "1.5" whole while a query reads 1 and 5. Lemmas and the words as
// written: a word still being typed, "krastavc", is a prefix of KRASTAVCE but not of its lemma krastavac.
// Stripped of word positions, which no search reads and which made the table a quarter larger.
const DOCUMENT = `strip(to_tsvector('prices.hr', f.folded_words) || to_tsvector('simple', f.folded_words))`;

// One chain's title can be wrong, so a variant the shown name leaves out needs this many chains to name it.
const VARIANT_CHAINS = 2;

// Part of every text's hash, so a change of these rules prepares all texts again.
const TEXT_RULES = createHash("md5")
  .update(DOCUMENT + TITLE_VARIANTS + VARIANT_CHAINS)
  .digest("hex");

// A local model's guess this sure lists a product on its type's category page; checked labels always do (owner,
// 2026-12-12: "Checked + sure guesses"). Compared as real, the column's type, so a stored 0.7 counts.
const SURE_LOCAL_PROBABILITY = 0.7;

// Cut names pile up at a chain's limit: Spar's 11,877 at 30 characters, but one Eurospin name at 40 (dev, 2026-12-21).
const CUT_NAME_LENGTH = 40;
const CUT_NAME_PILE = 100;

// The integer column's limit; a size typo such as "0.001G" must not overflow it and stop every rebuild.
const MAX_UNIT_CENTS = 2_000_000_000;

function safeTitle(name: string, key: string) {
  return `CASE WHEN tv.disputed IS NULL OR ${name} !~* tv.disputed THEN ${name}
    ELSE coalesce(nullif(btrim(regexp_replace(regexp_replace(${name}, tv.disputed, '', 'gi'),
      '^[^[:alnum:]]+$| +', ' ', 'g'), ' ,;-'), ''), ${key}) END`;
}

// What a result shows for each chain, by the rules the backend's live lookup follows (LIVE in ChainPrices.java): codes
// moved to another barcode keep their prices until an import clears them, and a current priced code names the chain when available.
const HITS = `
  -- Only overlapping codes need the individual store ids.
  chain_prices AS MATERIALIZED (
    SELECT key, chain_id, low AS min_cents, high AS max_cents, mean AS avg_cents, stores
    FROM summaries WHERE single_code
    UNION ALL
    SELECT key, chain_id, min(cents), max(cents), round(avg(cents))::integer, count(*)
    FROM (SELECT c.key, c.chain_id, u.store_id, min(least(g.price_cents, nullif(g.special_cents, 0))) AS cents
          FROM summaries s JOIN codes c USING (key, chain_id)
          JOIN prices.price_group g ON g.chain_product_id = c.id
          CROSS JOIN LATERAL unnest(g.store_ids) AS u(store_id)
          WHERE NOT s.single_code GROUP BY c.key, c.chain_id, u.store_id) cheapest
    GROUP BY key, chain_id),
  named AS (
    SELECT DISTINCT ON (c.key, c.chain_id) c.*
    FROM codes c JOIN per_code a ON a.chain_product_id = c.id
    ORDER BY c.key, c.chain_id, c.replaced_on IS NOT NULL, c.id),
  shown AS (SELECT chain_id, max(data_date) AS price_date FROM prices.chain_day GROUP BY chain_id),
  hits AS (
    INSERT INTO prices.search_hit (key, chains)
    SELECT v.key, jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
             'chain', c.code, 'code', n.code, 'name', ${safeTitle("n.name", "v.key")},
             'guarded_source', CASE WHEN tv.disputed IS NOT NULL AND n.name ~* tv.disputed THEN md5(regexp_replace(lower(n.name), '(?<![0-9])[^[:alnum:]]+', ' ', 'g')) END, 'brand', n.brand, 'category', n.category, 'unit', n.unit,
             'quantity', n.quantity, 'price_date', s.price_date, 'min_cents', v.min_cents, 'max_cents', v.max_cents,
             'avg_cents', v.avg_cents)))
    FROM chain_prices v
    JOIN named n ON n.key = v.key AND n.chain_id = v.chain_id
    JOIN prices.chain c ON c.id = v.chain_id
    JOIN shown s ON s.chain_id = v.chain_id
    LEFT JOIN titled tv ON tv.key = v.key
    GROUP BY v.key)`;

const REBUILD = `
  WITH lengths AS (
    SELECT chain_id, length(name) AS length, count(*) AS names FROM prices.chain_product
    WHERE replaced_on IS NULL AND name IS NOT NULL GROUP BY chain_id, length(name)),
  cut AS (
    SELECT chain_id, length FROM (
      SELECT DISTINCT ON (chain_id) * FROM lengths ORDER BY chain_id, length DESC) longest
    WHERE length <= ${CUT_NAME_LENGTH} AND names >= ${CUT_NAME_PILE}),
  -- The first pass over every price; a chain's figures are the ones the import writes to chain_price_history.
  per_code AS MATERIALIZED (
    SELECT chain_product_id, min(cents) AS min_cents, max(cents) AS max_cents,
           round(sum(cents::numeric * stores) / sum(stores))::integer AS avg_cents,
           sum(stores)::bigint AS stores
    FROM (SELECT chain_product_id, least(price_cents, coalesce(nullif(special_cents, 0), price_cents)) AS cents,
                 cardinality(store_ids) AS stores
          FROM prices.price_group) sold
    GROUP BY chain_product_id),
  priced AS (
    SELECT cp.product_id, cp.chain_id, cp.name, cp.brand, coalesce(cp.display_name, cp.name) AS shown_name,
           length(cp.name) >= coalesce(cut.length, 'infinity'::numeric) AS name_cut, cp.size_amount, cp.size_unit,
           -- The previous size can survive a failed recalculation after an import.
           bool_or(cp.sized_version IS DISTINCT FROM $5 OR ambiguous.id IS NOT NULL) AS uncertain,
           min(a.min_cents) AS cents, sum(a.stores)::bigint AS stores
    FROM prices.chain_product cp
    JOIN per_code a ON a.chain_product_id = cp.id
    LEFT JOIN unnest($4::integer[]) ambiguous(id) ON ambiguous.id = cp.id
    LEFT JOIN cut ON cut.chain_id = cp.chain_id
    WHERE cp.replaced_on IS NULL
    GROUP BY cp.product_id, cp.chain_id, cp.name, cp.brand, cp.display_name, cut.length, cp.size_amount, cp.size_unit),
  keyed AS (
    SELECT coalesce(l.product_key, p.key) AS key, priced.*
    FROM priced
    JOIN prices.product p ON p.id = priced.product_id
    LEFT JOIN catalogue.current_link l ON l.member_key = p.key),
  products AS (
    SELECT key,
           -- The longest uncut cleaned name with diacritics, since some chains cut names and Plodine drops diacritics.
           (array_agg(shown_name ORDER BY name_cut, shown_name ~ '[čćđšžČĆĐŠŽ]' DESC, length(shown_name) DESC, shown_name)
             FILTER (WHERE shown_name IS NOT NULL))[1] AS name,
           -- The card divides all shelf prices by one size, including a price from a linked code.
           CASE WHEN count(size_amount) = count(*) AND count(size_unit) = count(*)
                  AND min(size_amount) > 0 AND min(size_amount) = max(size_amount) AND min(size_unit) = max(size_unit)
                  AND NOT bool_or(uncertain)
             THEN ARRAY[min(size_unit), min(size_amount)::text] END AS size,

           mode() WITHIN GROUP (ORDER BY brand) AS brand,
           array_agg(DISTINCT chain_id ORDER BY chain_id) AS chain_ids,
           min(cents) AS min_cents,
           string_agg(DISTINCT coalesce(name, '') || ' ' || coalesce(brand, ''), ' ') AS words
    FROM keyed GROUP BY key),
  codes AS (
    SELECT coalesce(l.product_key, p.key) AS key, cp.id, cp.chain_id, cp.code, cp.name, cp.brand, cp.category, cp.unit,
           cp.quantity, cp.replaced_on
    FROM prices.chain_product cp
    JOIN prices.product p ON p.id = cp.product_id
    LEFT JOIN catalogue.current_link l ON l.member_key = p.key),
  pair_titles AS (
    SELECT key, string_agg(name, ' | ') AS names FROM codes
    WHERE replaced_on IS NULL AND key IN (
      SELECT key FROM codes WHERE replaced_on IS NULL AND name ~* '[0-9][^a-z0-9|]*p|v[.][[:space:]]*[0-9]+/[0-9]+')
    GROUP BY key),
  summaries AS MATERIALIZED (
    SELECT c.key, c.chain_id, min(c.id) = max(c.id) AS single_code, bool_or(c.replaced_on IS NOT NULL) AS retired,
           min(a.min_cents) AS low, max(a.max_cents) AS high, min(a.avg_cents) AS mean, min(a.stores) AS stores
    FROM codes c JOIN per_code a ON a.chain_product_id = c.id
    GROUP BY c.key, c.chain_id),
  -- One Schär loaf is "Kruh bijeli šnite" in one chain and gluten-free in seven others.
  titled AS (
    SELECT key, array_agg(variant ORDER BY variant) FILTER (WHERE supported AND NOT opposed) AS variants,
           string_agg(${disputedPattern()}, '|') FILTER (WHERE opposed) AS disputed
    FROM (SELECT key, evidence.variant, bool_or(evidence.contradicts) AS opposed,
                 (evidence.variant LIKE '@sauce:%' OR bool_or(chain_id IS NULL) OR count(DISTINCT chain_id) >= ${VARIANT_CHAINS}) AS supported
          FROM (SELECT c.key, c.chain_id, c.name, a.chain_product_id IS NOT NULL AS priced
                FROM codes c
                LEFT JOIN per_code a ON a.chain_product_id = c.id
                WHERE c.replaced_on IS NULL
                  -- A retired price can still be looked up by barcode after the product leaves search.
                  AND EXISTS (SELECT 1 FROM summaries s WHERE s.key = c.key)
                UNION ALL SELECT key, NULL AS chain_id, name, true FROM products) titles
          CROSS JOIN LATERAL (${TITLE_VARIANTS}) evidence
          -- A listing without a price can contradict a claim but cannot establish one.
          WHERE titles.priced OR evidence.contradicts
          GROUP BY key, evidence.variant
          ) votes
    GROUP BY key),
  ${HITS},
  -- Retired codes still contribute to the card's prices until their last offers clear.
  retired_prices AS (SELECT DISTINCT key FROM summaries WHERE retired),
  stores AS (
    SELECT key, sum(stores)::integer AS stores FROM chain_prices GROUP BY key),
  safe AS (
    SELECT raw.key, ${safeTitle("raw.name", "raw.key")} AS name, raw.brand, raw.words,
           raw.chain_ids, raw.min_cents, pt.names AS pair_names,
           CASE WHEN retired.key IS NOT NULL THEN NULL
                WHEN raw.size[1] = 'kom' AND ${hasPairsSql("pt.names")} THEN NULL
                ELSE raw.size END AS size,
           tv.variants, tv.disputed
    FROM products raw
    LEFT JOIN pair_titles pt ON pt.key = raw.key
    LEFT JOIN retired_prices retired ON retired.key = raw.key
    LEFT JOIN titled tv ON tv.key = raw.key),
  folded AS (
    SELECT p.key, coalesce(n.name, p.name, p.key) AS name,
           ${SHOWN_BRAND} AS brand, (bl.brand IS NOT NULL OR n.brand_only OR (${REVIEWED_SUGAR})) AS brand_labelled,
           CASE WHEN n.brand IS NOT NULL THEN d.batch_id END AS name_batch,
           CASE WHEN n.name IS NOT NULL THEN d.original_name END AS store_name,
           CASE WHEN n.name IS NOT NULL OR n.brand_only OR bl.brand IS NOT NULL OR (${REVIEWED_SUGAR}) THEN p.brand END AS store_brand, p.size, p.chain_ids, p.min_cents, s.stores, l.type_id, l.source,
           l.probability, t.id AS known_type, t.aisle_id, p.variants AS titled_variants,
           ${FOLDED_NAME} AS original_folded, ${FOLDED_WORDS} AS folded_words
    FROM safe p
    JOIN stores s ON s.key = p.key
    LEFT JOIN ${CURRENT_NAMES} d
      ON d.product_key = p.key
      AND d.original_name = coalesce(p.name, p.key) AND d.original_brand IS NOT DISTINCT FROM p.brand
    LEFT JOIN catalogue.brand_label candidate ON candidate.brand = coalesce(d.brand, d.original_brand)
    -- Evaluate the detail check once even though several columns depend on the result.
    LEFT JOIN LATERAL (
      SELECT d.name WHERE d.product_key IS NOT NULL
        AND (p.disputed IS NULL OR d.name !~* p.disputed)
        AND NOT starts_with(d.model, '${BRAND_ONLY_PREFIX}')
        AND ${keepsDetails("p.name", "d.name", SHOWN_BRAND.replaceAll("bl.", "candidate.").replaceAll("n.brand", "d.brand"), "p.size", "concat_ws(' | ', p.name, p.pair_names)")}
      OFFSET 0
    ) accepted ON true
    LEFT JOIN LATERAL (
      SELECT d.brand WHERE accepted.name IS NULL AND ${foldSql("d.brand")} ~ '[a-z]'
        AND ${inTitle("d.brand")} AND (candidate.brand IS NULL OR candidate.label = d.brand)
        AND (p.brand IS NULL OR NOT (${inTitle("p.brand")}) OR ${foldedWords("p.brand")} = ${foldedWords("d.brand")})
        AND NOT EXISTS (SELECT FROM catalogue.brand_label original WHERE original.brand = p.brand)
        AND NOT (${SUGAR_TITLE})
      OFFSET 0
    ) supported ON true
    CROSS JOIN LATERAL (
      SELECT accepted.name, CASE WHEN accepted.name IS NOT NULL THEN d.brand ELSE supported.brand END AS brand,
             supported.brand IS NOT NULL AS brand_only
    ) n
    LEFT JOIN catalogue.brand_label bl ON bl.brand = coalesce(n.brand, p.brand)
    LEFT JOIN catalogue.product_label l ON l.product_key = p.key AND l.taxonomy_version = $1
    LEFT JOIN catalogue.product_type t ON t.id = l.type_id),
  hashed AS (
    SELECT *, CASE WHEN store_name IS NULL THEN original_folded
      ELSE btrim(regexp_replace(${foldSql("name")}, '[^a-z0-9]+', ' ', 'g')) END AS folded_name,
      md5(concat_ws('|', '${TEXT_RULES}', original_folded, folded_words,
        array_to_string(titled_variants, ',')))::uuid AS text_hash FROM folded),
  built AS (
    SELECT f.key, f.name, f.brand, f.brand_labelled, f.name_batch, f.store_name, f.store_brand, f.type_id, f.aisle_id, f.size[2]::numeric AS size_amount, f.size[1] AS size_unit,
         -- The card's own sum, the lowest price over the shown size: a chain's wrong size once put milk at a fifth.
         CASE WHEN f.min_cents / nullif(f.size[2]::numeric, 0) < ${MAX_UNIT_CENTS}
           THEN round(f.min_cents / nullif(f.size[2]::numeric, 0))::integer END AS min_unit_cents,
         f.known_type IS NOT NULL
           AND (f.source <> 'local' OR coalesce(f.probability, 0) >= ${SURE_LOCAL_PROBABILITY}::real) AS type_sure,
         f.chain_ids, f.stores, f.min_cents, f.folded_name, f.text_hash,
         coalesce(k.variants, f.titled_variants, ARRAY[]::text[]) AS variants,
         coalesce(k.document, ${DOCUMENT}) AS document
    FROM hashed f
    LEFT JOIN kept_text k ON k.key = f.key AND k.text_hash = f.text_hash),
  ${RANKS}
  INSERT INTO prices.search_product
    (key, name, brand, type_id, aisle_id, type_sure, variants, chain_ids, stores, min_cents, folded_name, document,
     type_rank, aisle_rank, size_amount, size_unit, min_unit_cents, text_hash, name_batch, store_name, store_brand,
     brand_labelled)
  SELECT b.key, b.name, b.brand, b.type_id, b.aisle_id, b.type_sure, b.variants, b.chain_ids, b.stores, b.min_cents,
         b.folded_name, b.document, r.type_rank, r.aisle_rank, b.size_amount, b.size_unit, b.min_unit_cents, b.text_hash, b.name_batch, b.store_name, b.store_brand,
         b.brand_labelled
  FROM built b
  LEFT JOIN aisled r ON r.key = b.key
  -- A search mostly finds products of one type, so they lie together and it reads a third of the blocks.
  ORDER BY b.type_id, cardinality(b.chain_ids) DESC, b.stores DESC, b.key`;

// Preparing the texts was over half of a rebuild (dev, 2026-12-27), and most names stay the same from day to day.
const KEEP_TEXTS = `
  CREATE TEMP TABLE kept_text ON COMMIT DROP AS
  SELECT key, text_hash, variants, document FROM prices.search_product WHERE text_hash IS NOT NULL`;

const VARIANTS = `
  INSERT INTO prices.search_variant (variant)
  SELECT DISTINCT unnest(variants) FROM prices.search_product
  UNION ALL SELECT '@claims-v1'`;

// Every word of every chain's name, as written and as its lemma, all real words. Words of 3 or more letters, so the
// typo fix never maps a query word onto a size or a code.
const WORDS = `
  INSERT INTO prices.search_word (word, products)
  SELECT word, ndoc FROM ts_stat('SELECT document FROM prices.search_product')
  WHERE word ~ '^[a-z]{3,}$'`;

interface IQuotedSize {
  barcode: string | null;
  unitPriceSize: number | null;
  name: string | null;
  size_source: string | null;
  id: number;
  chain: string;
  size_unit: string;
  size_amount: number;
  quantity: string | null;
  unit: string | null;
}

function verifiedTeaQuote(
  row: IQuotedSize,
  quote: ReturnType<typeof sizeFromColumns>,
) {
  return (
    row.chain === "plodine" &&
    row.unit === "KOM" &&
    row.size_source === "name" &&
    row.size_unit === "kg" &&
    quote?.unit === "kg" &&
    quote.amount === row.size_amount * 10 &&
    reviewedTeaWeight(row.barcode, row.name) === row.size_amount
  );
}

function columnConflicts(row: IQuotedSize) {
  const quote = sizeFromColumns(row);
  if (verifiedTeaQuote(row, quote)) return false;
  if (
    quote &&
    (quote.unit === row.size_unit ||
      quote.unit === "kg" ||
      quote.unit === "l") &&
    (quote.unit !== row.size_unit || !agrees(quote, row.size_amount))
  )
    return true;
  return false;
}

function titleConflicts(row: IQuotedSize) {
  if (
    !row.name ||
    (row.size_source !== "quantity" && row.size_source !== "unit_price")
  )
    return false;
  const stated = titleMeasure({ ...row, name: row.name });
  if (!stated) return false;
  // A capsule count and its contents' weight can both be true.
  if (stated.unit === row.size_unit) return !agrees(stated, row.size_amount);
  return (
    (stated.unit === "kg" || stated.unit === "l") &&
    (row.size_unit === "kg" || row.size_unit === "l")
  );
}

async function conflictingQuotes(client: pg.PoolClient) {
  const conflicts: number[] = [];
  let last = 0;
  // Limit memory while checking the same quantity formats and retailer exceptions as the pack parser.
  for (;;) {
    const { rows } = await client.query<IQuotedSize>(
      `SELECT cp.id, cp.barcode, c.code AS chain, cp.unit_price_size::float8 AS "unitPriceSize", cp.name, cp.size_source, cp.size_unit, cp.size_amount::float8, cp.quantity, cp.unit
       FROM prices.chain_product cp JOIN prices.chain c ON c.id=cp.chain_id
       WHERE cp.id > $1 AND cp.replaced_on IS NULL AND cp.size_amount > 0
         AND (cp.quantity IS NOT NULL OR c.code='lidl' OR cp.size_source IN ('quantity','unit_price'))
       ORDER BY cp.id LIMIT 20000`,
      [last],
    );
    if (!rows.length) return conflicts;
    for (const row of rows) {
      if (columnConflicts(row) || titleConflicts(row)) conflicts.push(row.id);
      last = row.id;
    }
  }
}

/**
 * Rebuilds the search table from current prices, product links and type labels (price platform plan, step 5 D) in one
 * transaction, so searches read the old rows until it commits.
 */
export function rebuildSearch(
  client: pg.PoolClient,
  beforeRebuild?: () => Promise<void>,
): Promise<{ products: number; words: number }> {
  return inTransaction(client, async () => {
    // Rebuilding before the version switch would drop the category of most products.
    if (!(await isInstalled(client, TAXONOMY)))
      throw new Error(
        "Publish the matching catalogue before rebuilding search",
      );

    return fillSearch(client, TAXONOMY, beforeRebuild);
  });
}

/** The rebuild itself, for a caller that already holds a transaction. */
export async function fillSearch(
  client: pg.PoolClient,
  taxonomy: Taxonomy,
  beforeRebuild?: () => Promise<void>,
): Promise<{ products: number; words: number }> {
  // Prices of the wrong day, or an empty table, would replace a search that works.
  if (await groupsAreBehind(client)) {
    throw new Error("the price groups miss the newest import");
  }

  await client.query("SET LOCAL statement_timeout = '20min'");
  // At 64 MB the db's own memory hit 311 MB and the kernel killed Postgres in its 512 MB cap 43 times (dev, 2026-12).
  await client.query("SET LOCAL work_mem = '16MB'");
  await client.query("SET LOCAL hash_mem_multiplier = 1");
  await beforeRebuild?.();
  await client.query(KEEP_TEXTS);
  // Without the key the planner, which expects few products, would read the whole table once for each.
  await client.query("ALTER TABLE kept_text ADD PRIMARY KEY (key)");
  await client.query("DELETE FROM prices.search_product");
  await client.query("DELETE FROM prices.search_word");
  await client.query("DELETE FROM prices.search_variant");
  await client.query("DELETE FROM prices.search_hit");

  const { types, patterns } = typeNamePatterns(taxonomy);
  const products = await client.query(REBUILD, [
    taxonomy.version,
    types,
    patterns,
    await conflictingQuotes(client),
    SIZE_VERSION,
  ]);
  const words = await client.query(WORDS);
  await client.query(VARIANTS);

  // The backend reloads its words and type names when this changes.
  // Replaced, never updated: a restore leaves prices tables empty, this one included.
  await client.query("DELETE FROM prices.search_state");
  await client.query(
    "INSERT INTO prices.search_state (rebuilt_at, results_prepared) VALUES (now(), true)",
  );

  return { products: products.rowCount ?? 0, words: words.rowCount ?? 0 };
}

/** Rebuilds the search table after new prices; a failure is logged, since the prices are already in. */
export async function refreshSearch(pool: pg.Pool): Promise<void> {
  const started = Date.now();
  let client: pg.PoolClient | undefined;
  let failure: unknown;

  try {
    client = await pool.connect();
    log.info("search rebuilt", {
      ...(await rebuildSearch(client)),
      seconds: Math.round((Date.now() - started) / 1000),
    });
  } catch (error) {
    failure = error;
    log.error("search not rebuilt", { error: String(error) });
  } finally {
    // A client that failed mid-transaction is closed, not handed back to the pool.
    client?.release(failure instanceof Error ? failure : undefined);
  }
}
