import type { DuckDBConnection } from "@duckdb/node-api";

import { WRITTEN_CHANGES } from "../diff.js";
import { quote } from "../sql.js";

export const GROUP_COLUMNS = [
  "chain_product_id",
  "price_cents",
  "special_cents",
  "store_ids",
];

export const CHANGED_PRODUCTS = `SELECT DISTINCT cp FROM changes WHERE ${WRITTEN_CHANGES}`;

// A special price of 0 means the same as none, so both land in one group.
function groupsOfChain(table: string, chain: number, products: string) {
  return `
    SELECT cp, price, coalesce(special, 0) AS special,
           '{' || array_to_string(list(store ORDER BY store), ',') || '}' AS stores
    FROM ${table}
    WHERE chain_id = ${chain} AND NOT suspect AND available IS DISTINCT FROM false AND price IS NOT NULL ${products}
    GROUP BY ALL`;
}

async function exportGroups(
  duck: DuckDBConnection,
  table: "state" | "state_next",
  products: string,
  path: string,
) {
  await duck.run(
    "CREATE OR REPLACE TEMP TABLE price_group (cp INTEGER, price INTEGER, special INTEGER, stores VARCHAR)",
  );

  // One chain at a time, for the same memory reason as computeChanges.
  const chains = (
    await duck.runAndReadAll(`SELECT DISTINCT chain_id FROM ${table}`)
  ).getRows();

  for (const [chainId] of chains) {
    await duck.run(
      `INSERT INTO price_group ${groupsOfChain(table, Number(chainId), products)}`,
    );
  }

  await duck.run(`COPY (
      SELECT cp AS chain_product_id, price AS price_cents, special AS special_cents, stores AS store_ids
      FROM price_group ORDER BY cp, price, special
    ) TO ${quote(path)} (FORMAT csv, HEADER true)`);
  await duck.run("DROP TABLE price_group");
}

/** Every group of the disk copy as it stands. */
export function exportAllGroups(duck: DuckDBConnection, path: string) {
  return exportGroups(duck, "state", "", path);
}

/** All groups of the day's changed products, as the day leaves them. */
export function exportChangedGroups(duck: DuckDBConnection, path: string) {
  return exportGroups(
    duck,
    "state_next",
    `AND cp IN (${CHANGED_PRODUCTS})`,
    path,
  );
}
