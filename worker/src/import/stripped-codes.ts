import { join } from "node:path";

import type { DuckDBConnection } from "@duckdb/node-api";
import type pg from "pg";

import { log } from "../log.js";

import { readCsv } from "./sql.js";

const MIN_CODES = 20;
const MAX_HELD_DAYS = 7;

async function zeroPrefixedCodes(client: pg.PoolClient, chain: string) {
  const { rows } = await client.query<{ code: string }>(
    `SELECT cp.code FROM prices.chain_product cp JOIN prices.chain c ON c.id = cp.chain_id
     WHERE c.code = $1 AND cp.replaced_on IS NULL AND cp.code LIKE '0%'`,
    [chain],
  );

  return rows.map(({ code }) => code);
}

// Counted from the chain's last imported day, so a chain that drops its zeros for good is held for a week at most.
async function daysSinceImport(
  client: pg.PoolClient,
  chain: string,
  dataDate: string,
) {
  const { rows } = await client.query<{ days: number | null }>(
    `SELECT $2::date - max(d.data_date) AS days FROM prices.chain_day d JOIN prices.chain c ON c.id = d.chain_id
     WHERE c.code = $1 AND d.data_date < $2::date`,
    [chain, dataDate],
  );

  return rows[0]?.days ?? 0;
}

/**
 * Whether the chain's file passed through a spreadsheet that dropped the zeros its product codes start with, so a code
 * can name another product: on 4 days of 2026 Roto's wine keg 022247 came as 22247, the code of its Fanta. The chain
 * is then left out of the day, as if its file were missing.
 */
export async function hasStrippedCodes(
  client: pg.PoolClient,
  duck: DuckDBConnection,
  csvDir: string,
  chain: string,
  dataDate: string,
): Promise<boolean> {
  const known = await zeroPrefixedCodes(client, chain);

  if (known.length < MIN_CODES) return false;

  const listed = await duck.runAndReadAll(
    `SELECT DISTINCT product_id FROM ${readCsv(join(csvDir, chain, "prices.csv"))} WHERE product_id IS NOT NULL`,
  );
  const today = new Set(listed.getRows().map(([code]) => String(code)));
  const stripped = known.filter((code) => today.has(code.replace(/^0+/, "")));

  if (stripped.length * 2 < known.length) return false;

  const days = await daysSinceImport(client, chain, dataDate);
  const isHeld = days < MAX_HELD_DAYS;

  log.warn("product codes lost their leading zeros", {
    chain,
    dataDate,
    codes: stripped.length,
    held: isHeld,
  });

  return isHeld;
}
