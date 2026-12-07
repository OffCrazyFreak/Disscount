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

async function chainId(ctx: IChainContext): Promise<number> {
  const result = await ctx.pg.query<{ id: number }>(
    `INSERT INTO prices.chain (code, first_seen) VALUES ($1, $2)
     ON CONFLICT (code) DO UPDATE SET code = EXCLUDED.code RETURNING id`,
    [ctx.chain, ctx.dataDate],
  );

  return result.rows[0]!.id;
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
    "CREATE TEMP TABLE stage_store (code text, type text, address text, city text, zipcode text) ON COMMIT DROP",
  );
  await copyFileIn(
    ctx.pg,
    "stage_store",
    ["code", "type", "address", "city", "zipcode"],
    stagePath,
  );
  await ctx.pg.query(
    `INSERT INTO prices.store AS s (chain_id, code, type, address, city, zipcode, first_seen)
     SELECT DISTINCT ON (code) $1::smallint, code, type, address, city, zipcode, $2::date FROM stage_store ORDER BY code
     ON CONFLICT (chain_id, code) DO UPDATE
       SET type = coalesce(EXCLUDED.type, s.type), address = coalesce(EXCLUDED.address, s.address),
           city = coalesce(EXCLUDED.city, s.city), zipcode = coalesce(EXCLUDED.zipcode, s.zipcode)
     WHERE (s.type, s.address, s.city, s.zipcode) IS DISTINCT FROM
           (coalesce(EXCLUDED.type, s.type), coalesce(EXCLUDED.address, s.address),
            coalesce(EXCLUDED.city, s.city), coalesce(EXCLUDED.zipcode, s.zipcode))`,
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

// A chain's code keeps the product key it was first seen with; only its descriptive columns follow the file.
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
    `CREATE TEMP TABLE stage_product (${columns.map((column) => `${column} text`).join(", ")}) ON COMMIT DROP`,
  );
  await copyFileIn(ctx.pg, "stage_product", columns, stagePath);
  await ctx.pg.query(
    "INSERT INTO prices.product (key) SELECT DISTINCT key FROM stage_product ON CONFLICT (key) DO NOTHING",
  );
  await ctx.pg.query(
    `INSERT INTO prices.chain_product AS c (chain_id, code, product_id, barcode, name, brand, category, unit, quantity, first_seen)
     SELECT DISTINCT ON (s.code) $1::smallint, s.code, p.id, s.barcode, s.name, s.brand, s.category, s.unit, s.quantity, $2::date
     FROM stage_product s JOIN prices.product p ON p.key = s.key ORDER BY s.code
     ON CONFLICT (chain_id, code) DO UPDATE
       SET barcode = EXCLUDED.barcode, name = EXCLUDED.name, brand = EXCLUDED.brand,
           category = EXCLUDED.category, unit = EXCLUDED.unit, quantity = EXCLUDED.quantity
     WHERE (c.barcode, c.name, c.brand, c.category, c.unit, c.quantity) IS DISTINCT FROM
           (EXCLUDED.barcode, EXCLUDED.name, EXCLUDED.brand, EXCLUDED.category, EXCLUDED.unit, EXCLUDED.quantity)`,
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
