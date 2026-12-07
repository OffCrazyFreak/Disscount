import { existsSync } from "node:fs";
import { join } from "node:path";

import type { DuckDBConnection } from "@duckdb/node-api";
import type pg from "pg";

import { log } from "../log.js";

import { quote, readCsv } from "./sql.js";

interface IStoreRow {
  id: number;
  code: string;
  address: string | null;
  city: string | null;
}

interface IListedStore {
  code: string;
  address: string | null;
  city: string | null;
}

const MIN_STORES = 3;
const MAX_HELD_DAYS = 7;

// Trgovina Krk on 2026-11-28 and Vrutak on 2026-11-18 replaced every store code overnight; Vrutak's lasted one day.
function looksRenumbered(
  previous: Set<string>,
  known: Set<string>,
  today: Set<string>,
) {
  const kept = [...previous].filter((code) => today.has(code)).length;
  const added = [...today].filter((code) => !known.has(code)).length;

  return (
    previous.size >= MIN_STORES &&
    kept * 2 < previous.size &&
    added * 2 > today.size
  );
}

function place(address: string | null, city: string | null): string | null {
  if (!address || !city) {
    return null;
  }

  return `${address} ${city}`
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// Pairs each vanished store with the one new store at the same address and city, skipping any place shared twice.
function byUniquePlace<T extends IListedStore>(rows: T[]): Map<string, T> {
  const found = new Map<string, T | null>();

  for (const row of rows) {
    const key = place(row.address, row.city);

    if (key !== null) {
      found.set(key, found.has(key) ? null : row);
    }
  }

  return new Map(
    [...found].flatMap(([key, row]) => (row ? [[key, row] as const] : [])),
  );
}

function pairByPlace(vanished: IStoreRow[], added: IListedStore[]) {
  const byOld = byUniquePlace(vanished);
  const byNew = byUniquePlace(added);

  return [...byOld].flatMap(([key, old]) => {
    const next = byNew.get(key);

    return next ? [{ id: old.id, from: old.code, to: next.code }] : [];
  });
}

// The stores of the chain's last imported day, and every store code the chain ever used.
async function previousStores(
  client: pg.PoolClient,
  duck: DuckDBConnection,
  chain: string,
): Promise<{ previous: IStoreRow[]; known: Set<string> }> {
  const chainRow = await client.query<{ id: number }>(
    "SELECT id FROM prices.chain WHERE code = $1",
    [chain],
  );
  const chainId = chainRow.rows[0]?.id;

  if (chainId === undefined) {
    return { previous: [], known: new Set() };
  }

  const ids = (
    await duck.runAndReadAll(`SELECT DISTINCT store FROM state
      WHERE chain_id = ${chainId} AND last_seen = (SELECT max(last_seen) FROM state WHERE chain_id = ${chainId})`)
  )
    .getRows()
    .map(([id]) => Number(id));
  const stores = await client.query<IStoreRow & { previous: boolean }>(
    "SELECT id, code, address, city, id = ANY($2::int[]) AS previous FROM prices.store WHERE chain_id = $1",
    [chainId, ids],
  );

  return {
    previous: stores.rows.filter((store) => store.previous),
    known: new Set(stores.rows.map((store) => store.code)),
  };
}

async function listedStores(
  duck: DuckDBConnection,
  csvDir: string,
  chain: string,
): Promise<IListedStore[]> {
  const prices = join(csvDir, chain, "prices.csv");
  const stores = join(csvDir, chain, "stores.csv");
  const details = existsSync(stores)
    ? `LEFT JOIN (SELECT DISTINCT ON (store_id) store_id, address, city FROM ${readCsv(stores)}) s USING (store_id)`
    : "LEFT JOIN (SELECT NULL AS store_id, NULL AS address, NULL AS city WHERE false) s USING (store_id)";
  const rows = (
    await duck.runAndReadAll(
      `SELECT p.store_id, s.address, s.city
       FROM (SELECT DISTINCT store_id FROM ${readCsv(prices)} WHERE store_id IS NOT NULL) p ${details}`,
    )
  ).getRows();

  return rows.map(([code, address, city]) => ({
    code: String(code),
    address: address === null ? null : String(address),
    city: city === null ? null : String(city),
  }));
}

async function relink(
  client: pg.PoolClient,
  chain: string,
  pairs: { id: number; from: string; to: string }[],
) {
  const linked = [];

  for (const pair of pairs) {
    const result = await client.query(
      `UPDATE prices.store s SET code = $2 WHERE s.id = $1
       AND NOT EXISTS (SELECT 1 FROM prices.store o WHERE o.chain_id = s.chain_id AND o.code = $2)`,
      [pair.id, pair.to],
    );

    if (result.rowCount === 1) {
      linked.push(pair);
    }
  }

  log.warn("store codes renumbered", { chain, linked });
}

// A chain whose store codes were mostly replaced is held for a day, keeping its last prices. If the same new codes
// come again on a later day, each old store takes its new code by address and city, so its prices carry on. A hold
// that keeps changing codes for a week ends, and the chain imports as published.
export async function holdRenumberedStores(
  client: pg.PoolClient,
  duck: DuckDBConnection,
  csvDir: string,
  chain: string,
  dataDate: string,
): Promise<"held" | "imported"> {
  await duck.run(
    "CREATE TABLE IF NOT EXISTS held_store (chain VARCHAR, since DATE, data_date DATE, code VARCHAR)",
  );

  const { previous, known } = await previousStores(client, duck, chain);
  const listed = await listedStores(duck, csvDir, chain);
  const today = new Set(listed.map((store) => store.code));
  const previousCodes = new Set(previous.map((store) => store.code));

  if (!looksRenumbered(previousCodes, known, today)) {
    await duck.run(`DELETE FROM held_store WHERE chain = ${quote(chain)}`);
    return "imported";
  }

  const held = (
    await duck.runAndReadAll(
      `SELECT code FROM held_store WHERE chain = ${quote(chain)} AND data_date < DATE ${quote(dataDate)}`,
    )
  )
    .getRows()
    .map(([code]) => String(code));
  const first = (
    await duck.runAndReadAll(
      `SELECT strftime(min(since), '%Y-%m-%d') FROM held_store WHERE chain = ${quote(chain)}`,
    )
  ).getRows()[0]?.[0];
  const since = first ? String(first) : dataDate;
  const repeated =
    held.filter((code) => today.has(code)).length * 2 >= today.size;
  const expired =
    Date.parse(dataDate) - Date.parse(since) >= MAX_HELD_DAYS * 86_400_000;

  if (expired) {
    await duck.run(`DELETE FROM held_store WHERE chain = ${quote(chain)}`);
    log.warn("store code hold ended after a week", { chain, since });
    return "imported";
  }

  if (!repeated) {
    const codes = [...today]
      .map(
        (code) =>
          `(${quote(chain)}, DATE ${quote(since)}, DATE ${quote(dataDate)}, ${quote(code)})`,
      )
      .join(", ");

    await duck.run(`DELETE FROM held_store WHERE chain = ${quote(chain)}`);
    await duck.run(`INSERT INTO held_store VALUES ${codes}`);
    log.warn("store codes look renumbered, chain held for a day", {
      chain,
      dataDate,
      stores: today.size,
    });
    return "held";
  }

  const vanished = previous.filter((store) => !today.has(store.code));
  const added = listed.filter((store) => !known.has(store.code));

  await relink(client, chain, pairByPlace(vanished, added));
  await duck.run(`DELETE FROM held_store WHERE chain = ${quote(chain)}`);
  return "imported";
}
