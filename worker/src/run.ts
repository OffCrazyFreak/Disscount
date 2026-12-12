import type { ArchiveVersion } from "./archive/list.js";
import { importVersion, type IImportDependencies } from "./import-version.js";
import { syncTaxonomy } from "./catalogue/taxonomy.js";
import { refreshSearch } from "./search/rebuild.js";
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

  const imported = await importedVersions(deps.pool, dates);
  const pending = pendingVersions(archives, dates, imported);
  const importedDays = new Set(
    [...imported].map((id) => id.slice(0, id.indexOf("|"))),
  );

  return { pending, hasHistory: newest !== null, importedDays };
}

// About three hours of 30-minute runs: a short outage upstream or a flaky download clears in that time.
const HOLD_BACK_ATTEMPTS = 6;

// Newer days import over an older one for good, so while the older one keeps failing they wait a few runs for it.
async function earlierFailures(deps: IRunDependencies, date: string) {
  const result = await deps.pool.query<{ attempts: string }>(
    `SELECT count(*) AS attempts FROM prices.import_run, jsonb_array_elements_text(failures) AS failure
     WHERE failure LIKE $1 || ' %'`,
    [date],
  );

  return Number(result.rows[0]?.attempts ?? 0);
}

async function isStorageFull(store: IObjectStore) {
  const used = await store.totalBytes();
  if (used < STORAGE_LIMIT_BYTES) return null;

  return `price storage holds ${used} bytes, over its ${STORAGE_LIMIT_BYTES} byte limit`;
}

// A broken version holds the newer ones back only for its first few attempts, then they import and it is skipped.
// Before the first import there is no history to keep whole, so nothing waits.
async function importAll(
  pending: ArchiveVersion[],
  history: { hasHistory: boolean; importedDays: Set<string> },
  deps: IRunDependencies,
) {
  const imported: ArchiveVersion[] = [];
  const failures: string[] = [];

  for (const [index, version] of pending.entries()) {
    // Checked per day, because a catch-up of several days can grow the bucket past the limit.
    const full = await isStorageFull(deps.store).catch(
      (error: unknown) => `price storage size unknown: ${String(error)}`,
    );
    if (full) {
      failures.push(full);
      break;
    }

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

      const hasNewerDay = pending
        .slice(index + 1)
        .some((later) => later.date > version.date);
      // A republish of a day already imported leaves no gap when it fails, so nothing waits for it.
      const leavesGap =
        history.hasHistory && !history.importedDays.has(version.date);
      if (
        leavesGap &&
        hasNewerDay &&
        (await earlierFailures(deps, version.date).catch(() => 0)) <
          HOLD_BACK_ATTEMPTS
      ) {
        log.warn("holding newer days back for a failed day", {
          date: version.date,
        });
        break;
      }
    }
  }

  return { imported, failures };
}

// A new environment, or one just given the search table, gets it without waiting for the next archive.
async function searchIsEmpty(pool: IRunDependencies["pool"]): Promise<boolean> {
  const result = await pool.query(
    "SELECT 1 FROM prices.search_product LIMIT 1",
  );

  return result.rowCount === 0;
}

async function importPending(deps: IRunDependencies): Promise<RunOutcome> {
  const startedAt = deps.now();
  const today = toZagrebDate(startedAt);

  await removeAbandonedDirs(deps.workDir, startedAt);

  const { pending, ...history } = await findPending(deps, today);

  if (pending.length === 0) {
    log.info("no new archive version", { today });

    if (await searchIsEmpty(deps.pool)) {
      await refreshSearch(deps.pool);
    }

    return "idle";
  }

  const { imported, failures } = await importAll(pending, history, deps);

  if (imported.length > 0) {
    await refreshSearch(deps.pool);
  }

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
    log.info(
      "another import or history load is writing prices, skipping this run",
    );
    return "busy";
  }

  try {
    const client = await deps.pool.connect();

    // The taxonomy must never hold up prices, for example before Flyway has made its tables.
    try {
      await syncTaxonomy(client);
    } catch (error) {
      log.warn("taxonomy not synced", { error: String(error) });
    } finally {
      client.release();
    }

    return await importPending(deps);
  } finally {
    await lock.release();
  }
}
