import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { DuckDBConnection } from "@duckdb/node-api";
import type pg from "pg";

import { copyFileIn, copyQueryOut, toCsv } from "../db/copy.js";

import { log } from "../log.js";

import { moveChainScopedCodes } from "./chain-scoped-codes.js";
import { relinkToLastBarcode } from "./last-barcode.js";
import { productKey } from "./product-key.js";
import { quote, readCsv } from "./sql.js";

export interface IChainContext {
  pg: pg.PoolClient;
  duck: DuckDBConnection;
  csvDir: string;
  tmpDir: string;
  chain: string;
  dataDate: string;
}

// Looked up before the insert, because an upsert draws a new id on every run and the smallint ids would run out.
async function chainId(ctx: IChainContext): Promise<number> {
  const existing = await ctx.pg.query<{ id: number }>(
    "SELECT id FROM prices.chain WHERE code = $1",
    [ctx.chain],
  );

  if (existing.rows[0]) {
    return existing.rows[0].id;
  }

  const created = await ctx.pg.query<{ id: number }>(
    "INSERT INTO prices.chain (code, first_seen) VALUES ($1, $2) RETURNING id",
    [ctx.chain, ctx.dataDate],
  );

  return created.rows[0]!.id;
}

// Stores listed in stores.csv, plus any store that has prices but no row there, so its prices are not lost.
async function syncStores(ctx: IChainContext, id: number) {
  const storesPath = join(ctx.csvDir, ctx.chain, "stores.csv");
  const pricesPath = join(ctx.csvDir, ctx.chain, "prices.csv");
  const stagePath = join(ctx.tmpDir, "stores.csv");

  const listed = existsSync(storesPath)
    ? `SELECT store_id AS code, type, address, city, zipcode FROM ${readCsv(storesPath)}`
    : "SELECT NULL AS code, NULL AS type, NULL AS address, NULL AS city, NULL AS zipcode WHERE false";

  await ctx.duck.run(`COPY (
      WITH listed AS (${listed})
      SELECT * FROM listed WHERE code IS NOT NULL
      UNION ALL
      SELECT DISTINCT store_id, NULL, NULL, NULL, NULL FROM ${readCsv(pricesPath)}
      WHERE store_id IS NOT NULL AND store_id NOT IN (SELECT code FROM listed WHERE code IS NOT NULL)
    ) TO ${quote(stagePath)} (FORMAT csv, HEADER true)`);

  await ctx.pg.query(
    "CREATE TEMP TABLE stage_store (n bigint GENERATED ALWAYS AS IDENTITY, code text, type text, address text, city text, zipcode text) ON COMMIT DROP",
  );
  await copyFileIn(
    ctx.pg,
    "stage_store",
    ["code", "type", "address", "city", "zipcode"],
    stagePath,
  );
  // A duplicated code keeps its first row in the file.
  await ctx.pg.query(
    "CREATE TEMP TABLE stage_store_first ON COMMIT DROP AS SELECT DISTINCT ON (code) * FROM stage_store ORDER BY code, n",
  );
  await ctx.pg.query(
    `UPDATE prices.store s
     SET type = coalesce(f.type, s.type), address = coalesce(f.address, s.address),
         city = coalesce(f.city, s.city), zipcode = coalesce(f.zipcode, s.zipcode)
     FROM stage_store_first f
     WHERE s.chain_id = $1 AND s.code = f.code
       AND (s.type, s.address, s.city, s.zipcode) IS DISTINCT FROM
           (coalesce(f.type, s.type), coalesce(f.address, s.address), coalesce(f.city, s.city), coalesce(f.zipcode, s.zipcode))`,
    [id],
  );
  // Only new codes reach the insert, so known stores draw no ids.
  await ctx.pg.query(
    `INSERT INTO prices.store (chain_id, code, type, address, city, zipcode, first_seen)
     SELECT $1::smallint, f.code, f.type, f.address, f.city, f.zipcode, $2::date FROM stage_store_first f
     WHERE NOT EXISTS (SELECT 1 FROM prices.store s WHERE s.chain_id = $1 AND s.code = f.code)`,
    [id, ctx.dataDate],
  );
}

async function stageProducts(ctx: IChainContext): Promise<string | null> {
  const path = join(ctx.csvDir, ctx.chain, "products.csv");

  if (!existsSync(path)) {
    return null;
  }

  const reader = await ctx.duck.runAndReadAll(
    `SELECT product_id, barcode, name, brand, category, unit, quantity FROM ${readCsv(path)} WHERE product_id IS NOT NULL`,
  );
  const rows = reader
    .getRows()
    .map((row) => row.map((cell) => (cell === null ? null : String(cell))));
  const staged = rows.flatMap(([code, barcode, ...details]) => {
    const key = productKey(ctx.chain, code!, barcode ?? null);

    return key
      ? [
          [
            code!,
            key,
            barcode ?? null,
            ...details.map((value) => value ?? null),
          ],
        ]
      : [];
  });

  const stagePath = join(ctx.tmpDir, "products.csv");
  const header = "code,key,barcode,name,brand,category,unit,quantity\n";

  await writeFile(stagePath, header + toCsv(staged));

  return stagePath;
}

// A code moves to another barcode once this many of the chain's files in a row left its current one out, as a store
// price is delisted after a week: Lidl and Spar list some codes with a different barcode on alternate days (a 29-day
// archive replay: 9,168 switches and 5,266 returns at once, 1,847 and 60 after a week).
const SWITCH_AFTER_FILES = 7;

// The key each code sells under today: its current one while the file lists it, lists no barcode for the code at all
// (Roto's file lost them on 2026-11-19), or has left it out of under 7 files in a row; otherwise the file's first barcode. A
// `chain:code` key moves as soon as a barcode appears. Listing several barcodes in one file (Lidl, senko/cijene-api#119)
// keeps the current one whatever the row order.
const STAGE_TARGET = `
  CREATE TEMP TABLE stage_target ON COMMIT DROP AS
  WITH current AS (
    SELECT c.code, p.key, c.missing_files, c.missing_on FROM prices.chain_product c JOIN prices.product p ON p.id = c.product_id
    WHERE c.chain_id = $1 AND c.replaced_on IS NULL),
  listed AS (SELECT DISTINCT code, key FROM stage_product),
  barcoded AS (SELECT code, bool_or(position(':' IN key) = 0) AS any FROM stage_product GROUP BY code),
  first AS (
    SELECT DISTINCT ON (code) code, key FROM stage_product ORDER BY code, position(':' IN key) > 0, n),
  target AS (
    SELECT f.code,
           CASE WHEN NOT b.any
                  OR (position(':' IN cur.key) = 0
                      AND (l.key IS NOT NULL
                           OR cur.missing_files + (cur.missing_on IS NULL OR cur.missing_on < $2::date)::int < ${SWITCH_AFTER_FILES}))
                THEN coalesce(cur.key, f.key) ELSE f.key END AS key
    FROM first f
    JOIN barcoded b ON b.code = f.code
    LEFT JOIN current cur ON cur.code = f.code
    LEFT JOIN listed l ON l.code = f.code AND l.key = cur.key)
  SELECT t.code, t.key, l.key IS NOT NULL AS listed, b.any AS barcoded
  FROM target t JOIN barcoded b ON b.code = t.code LEFT JOIN listed l ON l.code = t.code AND l.key = t.key`;

// The file row that describes each code's key, or its first row (`own` false) when the code keeps a key the file no
// longer lists, whose barcode then stays as it was.
const STAGE_ROW = `
  CREATE TEMP TABLE stage_row ON COMMIT DROP AS
  SELECT DISTINCT ON (s.code) s.code, t.key, s.key = t.key AS own, s.barcode, s.name, s.brand, s.category, s.unit, s.quantity
  FROM stage_product s JOIN stage_target t ON t.code = s.code
  ORDER BY s.code, s.key = t.key DESC, s.n`;

// A detail of the code's row: filled from the file only from a row for the row's own barcode, never from the other
// barcode a held code's file lists.
function own(column: string, value = `coalesce(c.${column}, r.${column})`) {
  return `CASE WHEN r.own THEN ${value} ELSE c.${column} END`;
}

// Chains repair names later (Roto's "BA?VA" became "BAČVA"), so these follow the newest file (owner, 2026-12-21:
// "Follow the newest file"); an empty one keeps the last value, and a retried older day only fills empty ones.
function newest(column: string) {
  return own(
    column,
    `CASE WHEN $2::date >= coalesce(k.product_codes_on, $2::date) THEN coalesce(r.${column}, c.${column})
          ELSE coalesce(c.${column}, r.${column}) END`,
  );
}

// A chain's code follows its current barcode (price platform plan, step 5): a switch retires the code's row on the old
// product and adds or revives one on the new product. A row's name, brand, unit, quantity and barcode follow the file;
// its category stays as first seen, filled from a later file when empty.
async function syncProducts(ctx: IChainContext, id: number) {
  const stagePath = await stageProducts(ctx);

  if (!stagePath) {
    return;
  }

  const columns = [
    "code",
    "key",
    "barcode",
    "name",
    "brand",
    "category",
    "unit",
    "quantity",
  ];

  await ctx.pg.query(
    `CREATE TEMP TABLE stage_product (n bigint GENERATED ALWAYS AS IDENTITY, ${columns.map((column) => `${column} text`).join(", ")}) ON COMMIT DROP`,
  );
  await copyFileIn(ctx.pg, "stage_product", columns, stagePath);

  const relinked = await relinkToLastBarcode(ctx.pg, id, ctx.dataDate);

  if (relinked > 0) {
    log.info("codes back on their last barcode", {
      chain: ctx.chain,
      relinked,
    });
  }

  await ctx.pg.query(STAGE_TARGET, [id, ctx.dataDate]);
  await ctx.pg.query(STAGE_ROW);

  // Only new keys reach the insert, so known products draw no ids.
  await ctx.pg.query(
    `INSERT INTO prices.product (key)
     SELECT DISTINCT r.key FROM stage_row r
     WHERE NOT EXISTS (SELECT 1 FROM prices.product p WHERE p.key = r.key)`,
  );
  await ctx.pg.query(
    `UPDATE prices.chain_product c SET replaced_on = $2::date
     FROM stage_row r JOIN prices.product p ON p.key = r.key
     WHERE c.chain_id = $1 AND c.code = r.code AND c.replaced_on IS NULL AND c.product_id <> p.id`,
    [id, ctx.dataDate],
  );
  await ctx.pg.query(
    `UPDATE prices.chain_product c
     SET replaced_on = NULL, barcode = ${own("barcode", "r.barcode")}, name = ${newest("name")}, brand = ${newest("brand")},
         category = ${own("category")}, unit = ${newest("unit")}, quantity = ${newest("quantity")}, sized_version = NULL
     FROM stage_row r JOIN prices.product p ON p.key = r.key JOIN prices.chain k ON k.id = $1
     WHERE c.chain_id = $1 AND c.code = r.code AND c.product_id = p.id
       AND (c.replaced_on, c.barcode, c.name, c.brand, c.category, c.unit, c.quantity) IS DISTINCT FROM
           (NULL::date, ${own("barcode", "r.barcode")}, ${newest("name")}, ${newest("brand")}, ${own("category")}, ${newest("unit")},
            ${newest("quantity")})`,
    [id, ctx.dataDate],
  );
  // A file that lists a code's current barcode starts its count over; one that leaves it out, or the whole code, adds a
  // file once per data date newer than the last one counted (`missing_on`), so a retried, republished or older pending
  // day counts once. The count stops at the 7 a
  // switch needs, so a code gone for good is written 7 times at most. A file that gives the code no barcode at all
  // changes nothing, so a barcode returning after it still waits.
  const missed = `CASE WHEN c.missing_on >= $2::date THEN c.missing_files ELSE least(c.missing_files + 1, ${SWITCH_AFTER_FILES}) END`;
  // A listing resets the count only from a date the count has not passed, so a retried older day erases nothing newer.
  const stale = "c.missing_on > $2::date";
  const counted = `CASE WHEN t.listed AND ${stale} THEN c.missing_files WHEN t.listed THEN 0 ELSE ${missed} END`;
  // A reset keeps the listing's date, so an older day retried after it cannot count again; a code already at 0 keeps
  // an empty date, which spares a daily write for every listed code.
  const countedOn = `CASE WHEN t.listed AND (${stale} OR c.missing_files = 0) THEN c.missing_on ELSE greatest(c.missing_on, $2::date) END`;

  await ctx.pg.query(
    `UPDATE prices.chain_product c
     SET missing_files = ${counted},
         missing_on = ${countedOn}
     FROM stage_target t JOIN prices.product p ON p.key = t.key
     WHERE c.chain_id = $1 AND c.code = t.code AND c.product_id = p.id AND c.replaced_on IS NULL AND t.barcoded
       AND (c.missing_files, c.missing_on) IS DISTINCT FROM
           (${counted}, ${countedOn})`,
    [id, ctx.dataDate],
  );
  // Codes the file leaves out altogether, unless it lists under half of the codes of the chain's file of an earlier date
  // (a cut-off file); a retried date is judged against the same earlier file.
  await ctx.pg.query(
    `UPDATE prices.chain_product c SET missing_files = c.missing_files + 1, missing_on = $2::date
     FROM prices.product p
     WHERE p.id = c.product_id AND c.chain_id = $1 AND c.replaced_on IS NULL AND c.missing_files < ${SWITCH_AFTER_FILES}
       AND (c.missing_on IS NULL OR c.missing_on < $2::date) AND position(':' IN p.key) = 0
       AND NOT EXISTS (SELECT 1 FROM stage_target t WHERE t.code = c.code)
       AND (SELECT count(*) FROM stage_target) * 2 >=
           (SELECT coalesce(CASE WHEN product_codes_on = $2::date THEN product_codes_before ELSE product_codes END, 0)
            FROM prices.chain WHERE id = $1)`,
    [id, ctx.dataDate],
  );
  await ctx.pg.query(
    `UPDATE prices.chain
     SET product_codes_before = CASE WHEN product_codes_on = $2::date THEN product_codes_before ELSE product_codes END,
         product_codes = (SELECT count(*) FROM stage_target), product_codes_on = $2::date
     WHERE id = $1`,
    [id, ctx.dataDate],
  );
  // Only new code and product pairs reach the insert, so known rows draw no ids.
  await ctx.pg.query(
    `INSERT INTO prices.chain_product (chain_id, code, product_id, barcode, name, brand, category, unit, quantity, first_seen)
     SELECT $1::smallint, r.code, p.id, r.barcode, r.name, r.brand, r.category, r.unit, r.quantity, $2::date
     FROM stage_row r JOIN prices.product p ON p.key = r.key
     WHERE NOT EXISTS (SELECT 1 FROM prices.chain_product c WHERE c.chain_id = $1 AND c.code = r.code AND c.product_id = p.id)`,
    [id, ctx.dataDate],
  );
}

// The chain's code-to-id maps, which the day's price rows are joined with in DuckDB. Retired rows ('retired' in codes)
// are not joined with prices, but name the removals of their last store prices in the day's history file.
async function loadMaps(ctx: IChainContext, id: number) {
  const storeMap = join(ctx.tmpDir, "store-map.csv");
  const productMap = join(ctx.tmpDir, "product-map.csv");

  await copyQueryOut(
    ctx.pg,
    `SELECT code, id FROM prices.store WHERE chain_id = ${id}`,
    storeMap,
  );
  await copyQueryOut(
    ctx.pg,
    `SELECT c.code, c.id, p.key, (c.replaced_on IS NULL)::int AS current
     FROM prices.chain_product c JOIN prices.product p ON p.id = c.product_id WHERE c.chain_id = ${id}`,
    productMap,
  );

  await ctx.duck.run(
    `CREATE OR REPLACE TEMP TABLE map_store AS SELECT code, id::INTEGER AS id FROM ${readCsv(storeMap)}`,
  );
  await ctx.duck.run(
    `CREATE OR REPLACE TEMP TABLE map_all AS SELECT code, id::INTEGER AS id, key, current::INTEGER = 1 AS current
     FROM ${readCsv(productMap)}`,
  );
  await ctx.duck.run(
    "CREATE OR REPLACE TEMP TABLE map_product AS SELECT code, id, key FROM map_all WHERE current",
  );
  await ctx.duck.run(
    `INSERT INTO codes SELECT ${id}::SMALLINT, 'store', id, code, NULL FROM map_store
     UNION ALL SELECT ${id}::SMALLINT, CASE WHEN current THEN 'product' ELSE 'retired' END, id, code, key FROM map_all`,
  );
}

// Upserts the chain's stores and products in their own transaction: an id made for a version that later fails is harmless.
export async function syncChainCatalog(ctx: IChainContext): Promise<number> {
  await ctx.pg.query("BEGIN");

  try {
    const id = await chainId(ctx);

    await syncStores(ctx, id);

    const moved = await moveChainScopedCodes(
      ctx.pg,
      ctx.chain,
      id,
      ctx.dataDate,
    );

    if (moved > 0) {
      log.info("codes moved to chain keys", { chain: ctx.chain, moved });
    }

    await syncProducts(ctx, id);
    await ctx.pg.query("COMMIT");
    await loadMaps(ctx, id);

    return id;
  } catch (error) {
    await ctx.pg.query("ROLLBACK");
    throw error;
  }
}
