import { join } from "node:path";

import type { DuckDBConnection } from "@duckdb/node-api";
import type pg from "pg";

import { copyFileIn } from "../db/copy.js";
import { versionId, type ILedgerEntry } from "../ledger.js";

import {
  CHAIN_PRICE_COLUMNS,
  exportChainPrices,
  writeChainPrices,
} from "./chain-prices.js";
import { WRITTEN_CHANGES } from "./diff.js";
import { exportChangedGroups } from "./price-groups/collect-groups.js";
import { dropGroupsVersion } from "./price-groups/group-state.js";
import { writeChangedGroups } from "./price-groups/write-groups.js";
import { quote } from "./sql.js";
import { exportUnitSizes, writeUnitSizes } from "./unit-sizes.js";

export interface IApplyOptions {
  historyOnly?: boolean;
  /** The price groups match the version this day builds on, so the day's changes alone bring them up to date. */
  updatesGroups: boolean;
}

export interface IChainDay {
  chainId: number;
  rows: number;
  stores: number;
  flaggedRows: number;
  partial: boolean;
}

const STAGE_COLUMNS = [
  "cp",
  "store",
  "price",
  "special",
  "available",
  "kind",
  "old_price",
  "old_special",
  "chain_known",
];

// Changes in key order, which made the write about 5 times faster in the plan's measurement.
async function exportChanges(duck: DuckDBConnection, path: string) {
  await duck.run(`COPY (
      SELECT ${STAGE_COLUMNS.join(", ")} FROM changes WHERE ${WRITTEN_CHANGES} ORDER BY cp, store
    ) TO ${quote(path)} (FORMAT csv, HEADER true)`);
}

async function writePrices(client: pg.PoolClient, dataDate: string) {
  await client.query(
    `INSERT INTO prices.current_price AS c (chain_product_id, store_id, price_cents, special_cents, available, changed_on)
     SELECT cp, store, price, special, available, $1::date FROM stage_change WHERE kind IN ('new', 'price', 'available', 'shown')
     ON CONFLICT (chain_product_id, store_id) DO UPDATE
       SET price_cents = EXCLUDED.price_cents, special_cents = EXCLUDED.special_cents, available = EXCLUDED.available,
           changed_on = CASE WHEN (c.price_cents, c.special_cents) IS DISTINCT FROM (EXCLUDED.price_cents, EXCLUDED.special_cents)
                             THEN EXCLUDED.changed_on ELSE c.changed_on END
     WHERE (c.price_cents, c.special_cents, c.available) IS DISTINCT FROM
           (EXCLUDED.price_cents, EXCLUDED.special_cents, EXCLUDED.available)`,
    [dataDate],
  );
  await client.query(
    `DELETE FROM prices.current_price c USING stage_change s
     WHERE s.kind IN ('removed', 'hidden') AND c.chain_product_id = s.cp AND c.store_id = s.store`,
  );
}

// A chain seen for the first time brings no changes, only its first prices; a later version of the same day keeps
// the day's first old price and its newest new one. A shown price is compared with the last one users saw.
async function writeChangeLog(client: pg.PoolClient, dataDate: string) {
  await client.query("SELECT prices.keep_price_change_partitions($1::date)", [
    dataDate,
  ]);
  await client.query(
    `INSERT INTO prices.price_change AS p (data_date, chain_product_id, store_id, old_price_cents, new_price_cents,
                                         old_special_cents, new_special_cents)
     SELECT $1::date, cp, store, old_price, CASE WHEN kind = 'removed' THEN NULL ELSE price END,
            old_special, CASE WHEN kind = 'removed' THEN NULL ELSE special END
     FROM stage_change
     WHERE kind IN ('price', 'removed') OR (kind = 'new' AND chain_known)
        OR (kind = 'shown' AND (price, special) IS DISTINCT FROM (old_price, old_special))
     ON CONFLICT (data_date, chain_product_id, store_id) DO UPDATE
       SET new_price_cents = EXCLUDED.new_price_cents, new_special_cents = EXCLUDED.new_special_cents`,
    [dataDate],
  );
}

async function writeLedger(
  client: pg.PoolClient,
  entry: ILedgerEntry,
  chains: IChainDay[],
) {
  for (const chain of chains) {
    await client.query(
      `INSERT INTO prices.chain_day (chain_id, data_date, archive_updated, price_rows, stores, partial, flagged_rows)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (chain_id, data_date) DO UPDATE
         SET archive_updated = EXCLUDED.archive_updated, price_rows = EXCLUDED.price_rows, stores = EXCLUDED.stores,
             partial = EXCLUDED.partial, flagged_rows = EXCLUDED.flagged_rows`,
      [
        chain.chainId,
        entry.date,
        entry.updated,
        chain.rows,
        chain.stores,
        chain.partial,
        chain.flaggedRows,
      ],
    );
  }

  await client.query(
    `INSERT INTO prices.archive_version (data_date, updated, size, etag, imported_at, chains)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      entry.date,
      entry.updated,
      entry.size,
      entry.etag,
      entry.importedAt,
      JSON.stringify(entry.chains),
    ],
  );
}

async function writeCurrentDay(
  client: pg.PoolClient,
  path: string,
  dataDate: string,
) {
  await client.query(
    `CREATE TEMP TABLE stage_change (cp integer, store integer, price integer, special integer, available boolean,
     kind text, old_price integer, old_special integer, chain_known boolean) ON COMMIT DROP`,
  );
  await copyFileIn(client, "stage_change", STAGE_COLUMNS, path);
  await writePrices(client, dataDate);
  await writeChangeLog(client, dataDate);
}

async function writeHistory(
  client: pg.PoolClient,
  path: string,
  dataDate: string,
) {
  await client.query(
    `CREATE TEMP TABLE stage_chain_price (cp integer, avg integer, min integer, max integer, stores integer)
     ON COMMIT DROP`,
  );
  await copyFileIn(client, "stage_chain_price", CHAIN_PRICE_COLUMNS, path);
  await writeChainPrices(client, dataDate);
}

// The whole day in one transaction, so readers see either the old day or the new one, never half of it. The
// history backfill keeps only the history and the ledger: current prices and the change log are the live import's.
export async function applyDay(
  client: pg.PoolClient,
  duck: DuckDBConnection,
  tmpDir: string,
  entry: ILedgerEntry,
  chains: IChainDay[],
  { historyOnly = false, updatesGroups }: IApplyOptions,
) {
  const changesPath = join(tmpDir, "changes.csv");
  const historyPath = join(tmpDir, "chain-prices.csv");
  const unitSizesPath = join(tmpDir, "unit-sizes.csv");
  const groupsPath = join(tmpDir, "price-groups.csv");

  if (!historyOnly) {
    await exportChanges(duck, changesPath);
    await exportUnitSizes(duck, unitSizesPath);
  }

  if (updatesGroups) await exportChangedGroups(duck, groupsPath);

  await exportChainPrices(duck, historyPath);
  await client.query("BEGIN");

  try {
    if (!historyOnly) {
      await writeCurrentDay(client, changesPath, entry.date);
      await writeUnitSizes(client, unitSizesPath);
    }

    if (updatesGroups) {
      await writeChangedGroups(client, groupsPath, versionId(entry));
    } else if (!historyOnly) {
      await dropGroupsVersion(client);
    }

    await writeHistory(client, historyPath, entry.date);
    await writeLedger(client, entry, chains);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}
