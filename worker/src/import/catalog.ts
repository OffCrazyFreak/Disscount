import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { DuckDBConnection } from "@duckdb/node-api";
import type pg from "pg";

import { copyFileIn, copyQueryOut, toCsv } from "../db/copy.js";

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

// A chain's code keeps the product key and the details it was first seen with, as cijene.dev's import does;
// an empty detail is filled from a later file, and the barcode follows the file.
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
  await ctx.pg.query(
    "CREATE TEMP TABLE stage_product_first ON COMMIT DROP AS SELECT DISTINCT ON (code) * FROM stage_product ORDER BY code, n",
  );
  await ctx.pg.query(
    `UPDATE prices.chain_product c
     SET barcode = f.barcode, name = coalesce(c.name, f.name), brand = coalesce(c.brand, f.brand),
         category = coalesce(c.category, f.category), unit = coalesce(c.unit, f.unit), quantity = coalesce(c.quantity, f.quantity)
     FROM stage_product_first f
     WHERE c.chain_id = $1 AND c.code = f.code
       AND (c.barcode, c.name, c.brand, c.category, c.unit, c.quantity) IS DISTINCT FROM
           (f.barcode, coalesce(c.name, f.name), coalesce(c.brand, f.brand), coalesce(c.category, f.category),
            coalesce(c.unit, f.unit), coalesce(c.quantity, f.quantity))`,
    [id],
  );
  // Known codes keep their first key, so only new codes add product keys, and known rows draw no ids.
  await ctx.pg.query(
    "DELETE FROM stage_product_first f USING prices.chain_product c WHERE c.chain_id = $1 AND c.code = f.code",
    [id],
  );
  await ctx.pg.query(
    `INSERT INTO prices.product (key)
     SELECT DISTINCT f.key FROM stage_product_first f
     WHERE NOT EXISTS (SELECT 1 FROM prices.product p WHERE p.key = f.key)`,
  );
  await ctx.pg.query(
    `INSERT INTO prices.chain_product (chain_id, code, product_id, barcode, name, brand, category, unit, quantity, first_seen)
     SELECT $1::smallint, f.code, p.id, f.barcode, f.name, f.brand, f.category, f.unit, f.quantity, $2::date
     FROM stage_product_first f JOIN prices.product p ON p.key = f.key`,
    [id, ctx.dataDate],
  );
}

// The chain's code-to-id maps, which the day's price rows are joined with in DuckDB.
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
    `SELECT c.code, c.id, p.key FROM prices.chain_product c JOIN prices.product p ON p.id = c.product_id WHERE c.chain_id = ${id}`,
    productMap,
  );

  await ctx.duck.run(
    `CREATE OR REPLACE TEMP TABLE map_store AS SELECT code, id::INTEGER AS id FROM ${readCsv(storeMap)}`,
  );
  await ctx.duck.run(
    `CREATE OR REPLACE TEMP TABLE map_product AS SELECT code, id::INTEGER AS id, key FROM ${readCsv(productMap)}`,
  );
  await ctx.duck.run(
    `INSERT INTO codes SELECT ${id}::SMALLINT, 'store', id, code, NULL FROM map_store
     UNION ALL SELECT ${id}::SMALLINT, 'product', id, code, key FROM map_product`,
  );
}

// Upserts the chain's stores and products in their own transaction: an id made for a version that later fails is harmless.
export async function syncChainCatalog(ctx: IChainContext): Promise<number> {
  await ctx.pg.query("BEGIN");

  try {
    const id = await chainId(ctx);

    await syncStores(ctx, id);
    await syncProducts(ctx, id);
    await ctx.pg.query("COMMIT");
    await loadMaps(ctx, id);

    return id;
  } catch (error) {
    await ctx.pg.query("ROLLBACK");
    throw error;
  }
}
