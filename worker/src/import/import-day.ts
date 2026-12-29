import { existsSync } from "node:fs";
import { join } from "node:path";

import type pg from "pg";

import { withClient } from "../db/with-client.js";
import { versionId, type ILedgerEntry } from "../ledger.js";
import { log } from "../log.js";
import type { IUploadFile } from "../storage/upload-budget.js";
import type { IObjectStore } from "../storage/r2.js";

import { applyDay, type IChainDay } from "./apply.js";
import { syncChainCatalog } from "./catalog.js";
import { loadChainDay } from "./day.js";
import {
  advanceState,
  computeChanges,
  partialChains,
  prepareNextState,
} from "./diff.js";
import { computeChainPrices } from "./chain-prices.js";
import { defineChains, writeDayHistory, writeDayRejects } from "./history.js";
import { compareGroups } from "./price-groups/compare-groups.js";
import { groupsMatch } from "./price-groups/group-state.js";
import { ensureStateMatches } from "./rebuild-state.js";
import { holdRenumberedStores } from "./store-codes.js";
import { hasStrippedCodes } from "./stripped-codes.js";
import { appliedVersion, checkpointCodeHolds, openState } from "./state.js";
import { rememberPeerMedians } from "./peer-medians.js";
import { markSuspectPrices } from "./suspect.js";

export interface IImportDayInput {
  pool: pg.Pool;
  store: IObjectStore;
  checkUpload?: (files: IUploadFile[]) => Promise<void>;
  workDir: string;
  csvDir: string;
  tmpDir: string;
  entry: ILedgerEntry;
  // The history backfill: no current prices or change log, and no rebuild of the disk copy from them.
  historyOnly?: boolean;
}

async function loadChains(
  input: IImportDayInput,
  client: pg.PoolClient,
  duck: Awaited<ReturnType<typeof openState>>["duck"],
) {
  const days: Omit<IChainDay, "partial">[] = [];
  const codes = new Map<number, string>();

  for (const { chain } of input.entry.chains) {
    if (!existsSync(join(input.csvDir, chain, "prices.csv"))) {
      continue;
    }

    if (
      await hasStrippedCodes(
        client,
        duck,
        input.csvDir,
        chain,
        input.entry.date,
      )
    ) {
      continue;
    }

    if (
      (await holdRenumberedStores(
        client,
        duck,
        input.csvDir,
        chain,
        input.entry.date,
      )) === "held"
    ) {
      continue;
    }

    const chainId = await syncChainCatalog({
      pg: client,
      duck,
      csvDir: input.csvDir,
      tmpDir: input.tmpDir,
      chain,
      dataDate: input.entry.date,
    });
    const { rows, kept } = await loadChainDay(
      duck,
      input.csvDir,
      chain,
      chainId,
    );
    const [stores, flagged] = (
      await duck.runAndReadAll(
        `SELECT count(DISTINCT store), count(available) FROM day WHERE chain_id = ${chainId}`,
      )
    ).getRows()[0]!;

    codes.set(chainId, chain);
    days.push({
      chainId,
      rows: kept,
      stores: Number(stores),
      flaggedRows: Number(flagged),
    });

    if (kept < rows) {
      log.info("price rows left out", { chain, rows, kept });
    }
  }

  return { days, codes };
}

async function stageAndApplyDay(
  input: IImportDayInput,
  client: pg.PoolClient,
  duck: Awaited<ReturnType<typeof openState>>["duck"],
  updatesGroups: boolean,
) {
  const { days, codes } = await loadChains(input, client, duck);

  await markSuspectPrices(duck, input.entry.date);

  const counts = await computeChanges(duck, input.entry.date);
  const partial = await partialChains(duck);

  log.info("price changes", { date: input.entry.date, ...counts });
  await prepareNextState(duck, input.entry.date);
  await computeChainPrices(duck);

  // History first: a failed upload then fails the version before Postgres records it, so the next run retries it.
  if (codes.size > 0) {
    const file = `${input.entry.date}/${new Date(input.entry.updated).toISOString().replaceAll(":", "")}.parquet`;

    await defineChains(duck, codes);
    const files = [
      {
        key: `changes/v1/${file}`,
        path: await writeDayHistory(duck, input.tmpDir, input.entry.date),
      },
      {
        key: `rejects/v1/${file}`,
        path: await writeDayRejects(duck, input.tmpDir, input.entry.date),
      },
    ];

    await input.checkUpload?.(files);
    for (const { key, path } of files) {
      await input.store.putFile(key, path, "application/vnd.apache.parquet");
    }
  }

  await applyDay(
    client,
    duck,
    input.tmpDir,
    input.entry,
    // A file whose every row was left out shows nothing, so charts break there too.
    days.map((day) => ({
      ...day,
      partial: day.rows === 0 || partial.has(day.chainId),
    })),
    { historyOnly: input.historyOnly, updatesGroups },
  );
}

async function importWithState(
  input: IImportDayInput,
  client: pg.PoolClient,
  duck: Awaited<ReturnType<typeof openState>>["duck"],
) {
  await ensureStateMatches(client, duck, input.tmpDir, input.historyOnly);

  const updatesGroups =
    !input.historyOnly &&
    (await groupsMatch(client, await appliedVersion(duck)));

  await checkpointCodeHolds(client, duck, input.entry);

  // Barcode switches must roll back too when an archive cannot be uploaded.
  await client.query("BEGIN");
  try {
    await stageAndApplyDay(input, client, duck, updatesGroups);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }

  // Before the disk copy is marked applied; a crash after the Postgres commit rebuilds the copy and keeps these medians.
  await rememberPeerMedians(duck, input.entry.date);
  await advanceState(duck, versionId(input.entry));

  if (updatesGroups) {
    await compareGroups(client, duck, input.tmpDir, versionId(input.entry));
  }
}

// Imports one archive version: catalog, the day's diff, its R2 history, then Postgres in one transaction and the disk copy.
export async function importDay(input: IImportDayInput) {
  await withClient(input.pool, async (client) => {
    const state = await openState(input.workDir);

    try {
      await importWithState(input, client, state.duck);
    } finally {
      state.close();
    }
  });
}
