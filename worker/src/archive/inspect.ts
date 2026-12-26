import { existsSync } from "node:fs";
import { join } from "node:path";

import { DuckDBInstance, type DuckDBConnection } from "@duckdb/node-api";

import { readCsv } from "../import/sql.js";

const FILES = ["stores", "products", "prices"] as const;

export interface IChainFiles {
  chain: string;
  // Rows per file, or null when the file is missing from the chain's folder.
  rows: Record<(typeof FILES)[number], number | null>;
  storesWithPrices: number;
  // Extra rows that repeat a (store, product) pair already listed (senko/cijene-api#120).
  duplicatePriceRows: number;
}

async function count(connection: DuckDBConnection, sql: string) {
  const reader = await connection.runAndReadAll(sql);
  const row = reader.getRowObjectsJson()[0] ?? {};

  return Object.fromEntries(
    Object.entries(row).map(([key, value]) => [key, Number(value)]),
  );
}

async function inspectChain(
  connection: DuckDBConnection,
  dir: string,
  chain: string,
): Promise<IChainFiles> {
  const rows = {
    stores: null,
    products: null,
    prices: null,
  } as IChainFiles["rows"];

  for (const file of FILES) {
    const path = join(dir, chain, `${file}.csv`);

    if (existsSync(path)) {
      rows[file] =
        (await count(connection, `SELECT count(*) AS n FROM ${readCsv(path)}`))
          .n ?? 0;
    }
  }

  if (rows.prices === null || rows.prices === 0) {
    return { chain, rows, storesWithPrices: 0, duplicatePriceRows: 0 };
  }

  const prices = await count(
    connection,
    `SELECT count(DISTINCT store_id) AS stores,
            count(*) - count(DISTINCT (store_id, product_id)) AS duplicates
     FROM ${readCsv(join(dir, chain, "prices.csv"))}`,
  );

  return {
    chain,
    rows,
    storesWithPrices: prices.stores ?? 0,
    duplicatePriceRows: prices.duplicates ?? 0,
  };
}

// Measured on the 2026-12-05 archive: 1.8 s and about 570 MB resident for Konzum's 5.3M price rows.
export async function inspectChains(
  dir: string,
  chains: string[],
  tempDir: string,
): Promise<IChainFiles[]> {
  const instance = await DuckDBInstance.create(":memory:", {
    memory_limit: "512MB",
    threads: "2",
    temp_directory: tempDir,
  });
  const connection = await instance.connect();

  try {
    const results: IChainFiles[] = [];

    for (const chain of chains) {
      results.push(await inspectChain(connection, dir, chain));
    }

    return results;
  } finally {
    connection.closeSync();
    instance.closeSync();
  }
}
