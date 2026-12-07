import { existsSync } from "node:fs";
import { join } from "node:path";

import type pg from "pg";

import { versionId, type ILedgerEntry } from "../ledger.js";
import { log } from "../log.js";
import type { IObjectStore } from "../storage/r2.js";

import { applyDay, type IChainDay } from "./apply.js";
import { syncChainCatalog } from "./catalog.js";
import { loadChainDay } from "./day.js";
import { advanceState, computeChanges } from "./diff.js";
import { uploadDayHistory } from "./history.js";
import { ensureStateMatches } from "./rebuild-state.js";
import { openState } from "./state.js";

export interface IImportDayInput {
  pool: pg.Pool;
  store: IObjectStore;
  workDir: string;
  csvDir: string;
  tmpDir: string;
  entry: ILedgerEntry;
}

async function loadChains(
  input: IImportDayInput,
  client: pg.PoolClient,
  duck: Awaited<ReturnType<typeof openState>>["duck"],
) {
  const days: IChainDay[] = [];
  const codes = new Map<number, string>();

  for (const { chain } of input.entry.chains) {
    if (!existsSync(join(input.csvDir, chain, "prices.csv"))) {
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
    const stores = (
      await duck.runAndReadAll(
        `SELECT count(DISTINCT store) FROM day WHERE chain_id = ${chainId}`,
      )
    ).getRows()[0]![0];

    codes.set(chainId, chain);
    days.push({ chainId, rows: kept, stores: Number(stores) });

    if (kept < rows) {
      log.info("price rows left out", { chain, rows, kept });
    }
  }

  return { days, codes };
}

// Imports one archive version: catalog, the day's diff, its R2 history, then Postgres in one transaction and the disk copy.
export async function importDay(input: IImportDayInput) {
  const client = await input.pool.connect();
  const state = await openState(input.workDir);

  try {
    await ensureStateMatches(client, state.duck, input.tmpDir);

    const { days, codes } = await loadChains(input, client, state.duck);
    const counts = await computeChanges(state.duck, input.entry.date);

    log.info("price changes", { date: input.entry.date, ...counts });

    // History first: a failed upload then fails the version before Postgres records it, so the next run retries it.
    await uploadDayHistory(
      state.duck,
      input.store,
      codes,
      input.tmpDir,
      input.entry.date,
      `changes/v1/${input.entry.date}/${new Date(input.entry.updated).toISOString().replaceAll(":", "")}.parquet`,
    );
    await applyDay(client, state.duck, input.tmpDir, input.entry, days);
    await advanceState(state.duck, input.entry.date, versionId(input.entry));
  } finally {
    state.close();
    client.release();
  }
}
