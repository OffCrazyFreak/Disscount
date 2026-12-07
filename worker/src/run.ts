import type { ArchiveVersion } from "./archive/list.js";
import { importVersion, type IImportDependencies } from "./import-version.js";
import { tryRunLock } from "./db/run-lock.js";
import {
  importedVersions,
  latestImportedVersion,
  pendingVersions,
} from "./ledger.js";
import { log } from "./log.js";
import { STORAGE_LIMIT_BYTES, type IObjectStore } from "./storage/r2.js";
import { removeAbandonedDirs } from "./work-dir.js";
import { previousDate, toZagrebDate } from "./zagreb-date.js";

export type IRunDependencies = IImportDependencies;

export type RunOutcome = "idle" | "imported" | "busy";

// From the newest imported day on, so a worker that was down for days imports every day it missed, oldest first.
// The first import takes yesterday too, so the 09:00 run still picks up a version published after the evening.
function watchedDates(
  archives: ArchiveVersion[],
  newestImported: string | undefined,
  today: string,
) {
  if (!newestImported) return [previousDate(today), today];

  return [...new Set(archives.map((archive) => archive.date))].filter(
    (date) => date >= newestImported && date <= today,
  );
}

async function findPending(deps: IRunDependencies, today: string) {
  const archives = await deps.fetchArchiveList();
  const newest = await latestImportedVersion(deps.pool);
  const dates = watchedDates(
    archives,
    newest?.slice(0, newest.indexOf("|")),
    today,
  );

  return pendingVersions(
    archives,
    dates,
    await importedVersions(deps.pool, dates),
  );
}

async function assertStorageBelowLimit(store: IObjectStore) {
  const used = await store.totalBytes();

  if (used >= STORAGE_LIMIT_BYTES) {
    throw new Error(
      `price storage holds ${used} bytes, over its ${STORAGE_LIMIT_BYTES} byte limit`,
    );
  }
}

// One broken version must not hold back the others, so each is tried and the failures are returned together.
async function importAll(pending: ArchiveVersion[], deps: IRunDependencies) {
  const imported: ArchiveVersion[] = [];
  const failures: string[] = [];

  for (const version of pending) {
    try {
      log.info("importing archive version", {
        date: version.date,
        updated: version.updated,
      });

      const entry = await importVersion(version, deps);

      log.info("archive version imported", {
        date: entry.date,
        updated: entry.updated,
        chains: entry.chains.length,
      });
      imported.push(version);
    } catch (error) {
      log.error("archive version failed", {
        date: version.date,
        updated: version.updated,
        error: String(error),
      });
      failures.push(`${version.date} (${version.updated}): ${String(error)}`);
    }
  }

  return { imported, failures };
}

async function importPending(deps: IRunDependencies): Promise<RunOutcome> {
  const startedAt = deps.now();
  const today = toZagrebDate(startedAt);

  await removeAbandonedDirs(deps.workDir, startedAt);

  const pending = await findPending(deps, today);

  if (pending.length === 0) {
    log.info("no new archive version", { today });
    return "idle";
  }

  await assertStorageBelowLimit(deps.store);

  const { imported, failures } = await importAll(pending, deps);

  await deps.pool.query(
    "INSERT INTO prices.import_run (started_at, finished_at, versions, failures) VALUES ($1, $2, $3, $4)",
    [
      startedAt,
      deps.now(),
      JSON.stringify(imported.map(({ date, updated }) => ({ date, updated }))),
      JSON.stringify(failures),
    ],
  );

  if (failures.length > 0) {
    throw new Error(
      `${failures.length} archive version(s) failed: ${failures.join("; ")}`,
    );
  }

  return "imported";
}

export async function runOnce(deps: IRunDependencies): Promise<RunOutcome> {
  const lock = await tryRunLock(deps.pool);

  if (!lock) {
    log.info("another import or replay is writing prices, skipping this run");
    return "busy";
  }

  try {
    return await importPending(deps);
  } finally {
    await lock.release();
  }
}
