import { appendFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { DuckDBConnection } from "@duckdb/node-api";
import type pg from "pg";

import { copyFileIn, toCsv } from "../db/copy.js";
import { productKey } from "../import/product-key.js";

const CHUNK = 100_000;
const COLUMNS = [
  "chain",
  "code",
  "key",
  "barcode",
  "name",
  "brand",
  "category",
  "unit",
  "quantity",
  "first_seen",
];

// Keys are built in TypeScript, so the replay and the daily import share one productKey.
async function stageFile(duck: DuckDBConnection, dir: string) {
  const path = join(dir, "first-seen.csv");

  await writeFile(path, `${COLUMNS.join(",")}\n`);

  for (let offset = 0; ; offset += CHUNK) {
    const rows = (
      await duck.runAndReadAll(`SELECT chain, code, barcode, name, brand, category, unit, quantity,
          strftime(first_seen, '%Y-%m-%d') FROM first_seen ORDER BY chain, code LIMIT ${CHUNK} OFFSET ${offset}`)
    ).getRows();

    if (rows.length === 0) {
      return path;
    }

    const staged = rows.flatMap((row) => {
      const [chain, code, barcode, ...rest] = row.map((cell) =>
        cell === null ? null : String(cell),
      );
      const key = productKey(chain!, code!, barcode ?? null);

      return key ? [[chain!, code!, key, barcode ?? null, ...rest]] : [];
    });

    await appendFile(path, toCsv(staged));
  }
}

const STATEMENTS = {
  chains: `INSERT INTO prices.chain (code, first_seen)
    SELECT s.chain, min(s.first_seen) FROM stage_first s
    WHERE NOT EXISTS (SELECT 1 FROM prices.chain c WHERE c.code = s.chain) GROUP BY s.chain`,
  chainDates: `UPDATE prices.chain c SET first_seen = s.first_seen
    FROM (SELECT chain, min(first_seen) AS first_seen FROM stage_first GROUP BY chain) s
    WHERE c.code = s.chain AND c.first_seen > s.first_seen`,
  keys: `INSERT INTO prices.product (key)
    SELECT DISTINCT s.key FROM stage_first s
    WHERE NOT EXISTS (SELECT 1 FROM prices.product p WHERE p.key = s.key)`,
  relinked: `UPDATE prices.chain_product cp SET product_id = p.id, first_seen = s.first_seen,
      name = coalesce(s.name, cp.name), brand = coalesce(s.brand, cp.brand), category = coalesce(s.category, cp.category),
      unit = coalesce(s.unit, cp.unit), quantity = coalesce(s.quantity, cp.quantity)
    FROM stage_first s JOIN prices.chain c ON c.code = s.chain JOIN prices.product p ON p.key = s.key
    WHERE cp.chain_id = c.id AND cp.code = s.code
      AND (cp.product_id, cp.first_seen, cp.name, cp.brand, cp.category, cp.unit, cp.quantity) IS DISTINCT FROM
          (p.id, s.first_seen, coalesce(s.name, cp.name), coalesce(s.brand, cp.brand), coalesce(s.category, cp.category),
           coalesce(s.unit, cp.unit), coalesce(s.quantity, cp.quantity))`,
  added: `INSERT INTO prices.chain_product (chain_id, code, product_id, barcode, name, brand, category, unit, quantity, first_seen)
    SELECT c.id, s.code, p.id, s.barcode, s.name, s.brand, s.category, s.unit, s.quantity, s.first_seen
    FROM stage_first s JOIN prices.chain c ON c.code = s.chain JOIN prices.product p ON p.key = s.key
    WHERE NOT EXISTS (SELECT 1 FROM prices.chain_product cp WHERE cp.chain_id = c.id AND cp.code = s.code)`,
  orphans: `DELETE FROM prices.product p
    WHERE NOT EXISTS (SELECT 1 FROM prices.chain_product cp WHERE cp.product_id = p.id)`,
};

export type FirstBarcodeCounts = Record<keyof typeof STATEMENTS, number>;

// One transaction: readers see the old links or the replayed ones. Prices hang off chain product ids, which stay.
export async function applyFirstBarcodes(
  client: pg.PoolClient,
  duck: DuckDBConnection,
  dir: string,
): Promise<FirstBarcodeCounts> {
  const path = await stageFile(duck, dir);
  const counts = {} as FirstBarcodeCounts;

  await client.query("BEGIN");

  try {
    await client.query(
      `CREATE TEMP TABLE stage_first (${COLUMNS.map((column) => `${column} ${column === "first_seen" ? "date" : "text"}`).join(", ")}) ON COMMIT DROP`,
    );
    await copyFileIn(client, "stage_first", COLUMNS, path);

    for (const [name, sql] of Object.entries(STATEMENTS)) {
      counts[name as keyof typeof STATEMENTS] =
        (await client.query(sql)).rowCount ?? 0;
    }

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }

  return counts;
}
