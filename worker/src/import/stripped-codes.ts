import { join } from "node:path";

import type { DuckDBConnection } from "@duckdb/node-api";
import type pg from "pg";

import { log } from "../log.js";

import { quote, readCsv } from "./sql.js";

const MIN_CODES = 20;
const MAX_HELD_DAYS = 7;

// Only codes the disk copy still prices: long gone ones would hide that most of today's lost their zeros.
async function pricedCodes(
  client: pg.PoolClient,
  duck: DuckDBConnection,
  chain: string,
) {
  const chainRow = await client.query<{ id: number }>(
    "SELECT id FROM prices.chain WHERE code = $1",
    [chain],
  );
  const chainId = chainRow.rows[0]?.id;

  if (chainId === undefined) return [];

  const priced = await duck.runAndReadAll(
    `SELECT DISTINCT cp FROM state WHERE chain_id = ${chainId}`,
  );
  const { rows } = await client.query<{ code: string }>(
    "SELECT code FROM prices.chain_product WHERE id = ANY($1::int[])",
    [priced.getRows().map(([id]) => Number(id))],
  );

  return rows.map(({ code }) => code);
}

// The day the chain's files began to lose their zeros, kept until a whole file comes.
async function strippedSince(
  duck: DuckDBConnection,
  chain: string,
  dataDate: string,
): Promise<string> {
  await duck.run(`INSERT INTO stripped_chain SELECT ${quote(chain)}, DATE ${quote(dataDate)}
    WHERE NOT EXISTS (SELECT 1 FROM stripped_chain WHERE chain = ${quote(chain)})`);

  const since = await duck.runAndReadAll(
    `SELECT strftime(since, '%Y-%m-%d') FROM stripped_chain WHERE chain = ${quote(chain)}`,
  );

  return String(since.getRows()[0]![0]);
}

function withoutZeros(code: string): string {
  return code.replace(/^0+/, "");
}

async function forgetStripped(duck: DuckDBConnection, chain: string) {
  await duck.run(`DELETE FROM stripped_chain WHERE chain = ${quote(chain)}`);
}

/**
 * Whether the chain's file passed through a spreadsheet that dropped the zeros its product codes start with, so a code
 * can name another product: on 4 days of 2026 Roto's wine keg 022247 came as 22247, the code of its Fanta. The chain
 * is then left out of the day, as if its file were missing, for a week at most: after that it changed its codes.
 */
export async function hasStrippedCodes(
  client: pg.PoolClient,
  duck: DuckDBConnection,
  csvDir: string,
  chain: string,
  dataDate: string,
): Promise<boolean> {
  await duck.run(
    "CREATE TABLE IF NOT EXISTS stripped_chain (chain VARCHAR, since DATE)",
  );

  // A code whose shorter twin the chain sells too is left out, since both then belong in the file.
  const priced = new Set(await pricedCodes(client, duck, chain));
  const known = [...priced].filter(
    (code) => code.startsWith("0") && !priced.has(withoutZeros(code)),
  );

  if (known.length < MIN_CODES) {
    await forgetStripped(duck, chain);
    return false;
  }

  const listed = await duck.runAndReadAll(
    `SELECT DISTINCT product_id FROM ${readCsv(join(csvDir, chain, "prices.csv"))} WHERE product_id IS NOT NULL`,
  );
  const today = new Set(listed.getRows().map(([code]) => String(code)));
  const stripped = known.filter((code) => today.has(withoutZeros(code)));

  if (stripped.length * 2 < known.length) {
    await forgetStripped(duck, chain);
    return false;
  }

  const since = await strippedSince(duck, chain, dataDate);
  const isHeld =
    Date.parse(dataDate) - Date.parse(since) < MAX_HELD_DAYS * 86_400_000;

  log.warn("product codes lost their leading zeros", {
    chain,
    dataDate,
    since,
    codes: stripped.length,
    held: isHeld,
  });

  return isHeld;
}
