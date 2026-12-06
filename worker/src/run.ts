import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";

import { downloadArchive } from "./archive/download.js";
import { extractArchive, listChains } from "./archive/extract.js";
import { inspectChains } from "./archive/inspect.js";
import type { ArchiveVersion } from "./archive/list.js";
import {
  ledgerKey,
  ledgerPrefix,
  pendingVersions,
  type ILedgerEntry,
} from "./ledger.js";
import { log } from "./log.js";
import { STORAGE_LIMIT_BYTES, type IObjectStore } from "./storage/r2.js";
import { previousDate, toZagrebDate } from "./zagreb-date.js";

const RUNS_PREFIX = "runs/v1";

export interface IRunDependencies {
  store: IObjectStore;
  workDir: string;
  now: () => Date;
  fetchArchiveList: () => Promise<ArchiveVersion[]>;
  downloadArchive?: typeof downloadArchive;
}

export type RunOutcome = "idle" | "imported";

async function importVersion(
  version: ArchiveVersion,
  deps: IRunDependencies,
): Promise<ILedgerEntry> {
  const dir = join(deps.workDir, version.date);

  await rm(dir, { recursive: true, force: true });
  await mkdir(join(dir, "duckdb"), { recursive: true });

  try {
    const download = deps.downloadArchive ?? downloadArchive;
    const archive = await download(version, join(dir, "archive.zip"));
    const csvDir = join(dir, "csv");

    await extractArchive(archive.path, csvDir);
    await rm(archive.path);

    const chains = await inspectChains(
      csvDir,
      await listChains(csvDir),
      join(dir, "duckdb"),
    );

    return {
      date: version.date,
      updated: version.updated,
      size: version.size,
      etag: archive.etag,
      importedAt: deps.now().toISOString(),
      chains,
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// One scheduled run: import every archive version of today and yesterday that the ledger lacks.
// Yesterday is included so the 09:00 run still picks up a version published after the last evening run.
export async function runOnce(deps: IRunDependencies): Promise<RunOutcome> {
  const startedAt = deps.now();
  const today = toZagrebDate(startedAt);
  const dates = [previousDate(today), today];

  const keys = new Set(
    (
      await Promise.all(
        dates.map((date) => deps.store.listKeys(ledgerPrefix(date))),
      )
    ).flat(),
  );
  const pending = pendingVersions(await deps.fetchArchiveList(), dates, keys);

  if (pending.length === 0) {
    log.info("no new archive version", { dates });
    return "idle";
  }

  const used = await deps.store.totalBytes();

  if (used >= STORAGE_LIMIT_BYTES) {
    throw new Error(
      `price storage holds ${used} bytes, over its ${STORAGE_LIMIT_BYTES} byte limit`,
    );
  }

  for (const version of pending) {
    log.info("importing archive version", {
      date: version.date,
      updated: version.updated,
    });

    const entry = await importVersion(version, deps);

    await deps.store.putJson(ledgerKey(version), entry);
    log.info("archive version imported", {
      date: version.date,
      updated: version.updated,
      chains: entry.chains.length,
    });
  }

  await deps.store.putJson(
    `${RUNS_PREFIX}/${today}/${startedAt.toISOString().replaceAll(":", "")}.json`,
    {
      startedAt: startedAt.toISOString(),
      finishedAt: deps.now().toISOString(),
      versions: pending.map(({ date, updated }) => ({ date, updated })),
    },
  );

  return "imported";
}
