import type { ArchiveVersion } from "./archive/list.js";
import { importVersion, type IImportDependencies } from "./import-version.js";
import { ledgerKey, ledgerPrefix, pendingVersions } from "./ledger.js";
import { log } from "./log.js";
import { STORAGE_LIMIT_BYTES, type IObjectStore } from "./storage/r2.js";
import { removeAbandonedDirs } from "./work-dir.js";
import { previousDate, toZagrebDate } from "./zagreb-date.js";

const RUNS_PREFIX = "runs/v1";

export interface IRunDependencies extends IImportDependencies {
  store: IObjectStore;
}

export type RunOutcome = "idle" | "imported";

async function importAndRecord(
  version: ArchiveVersion,
  deps: IRunDependencies,
) {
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

// Yesterday too, so the 09:00 run still picks up a version published after the last evening run.
async function findPending(deps: IRunDependencies, today: string) {
  const dates = [previousDate(today), today];
  const keyLists = await Promise.all(
    dates.map((date) => deps.store.listKeys(ledgerPrefix(date))),
  );

  return pendingVersions(
    await deps.fetchArchiveList(),
    dates,
    new Set(keyLists.flat()),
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
      await importAndRecord(version, deps);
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

export async function runOnce(deps: IRunDependencies): Promise<RunOutcome> {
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

  await deps.store.putJson(
    `${RUNS_PREFIX}/${today}/${startedAt.toISOString().replaceAll(":", "")}.json`,
    {
      startedAt: startedAt.toISOString(),
      finishedAt: deps.now().toISOString(),
      versions: imported.map(({ date, updated }) => ({ date, updated })),
      failures,
    },
  );

  if (failures.length > 0) {
    throw new Error(
      `${failures.length} archive version(s) failed: ${failures.join("; ")}`,
    );
  }

  return "imported";
}
