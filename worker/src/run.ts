import type pg from "pg";

import type { ArchiveVersion } from "./archive/list.js";
import { importVersion, type IImportDependencies } from "./import-version.js";
import { fillStaleGroups } from "./import/price-groups/fill-groups.js";
import { linkSwitches } from "./catalogue/link-switches.js";
import { linkTwins } from "./catalogue/link-twins.js";
import { syncLinks } from "./catalogue/links.js";
import { sizeChainProducts } from "./catalogue/names/size-products.js";
import { TAXONOMY } from "./catalogue/taxonomy.js";
import { refreshSearch } from "./search/rebuild.js";
import { tryRunLock } from "./db/run-lock.js";
import {
  importedVersions,
  latestImportedVersion,
  pendingVersions,
} from "./ledger.js";
import { checkNightlyLabels } from "./labelling/check-labels.js";
import type { decide } from "./labelling/decision1.js";
import { labelNewProducts } from "./labelling/label-new.js";
import { loadTypeModel, type ITypeModel } from "./labelling/model.js";
import { log } from "./log.js";
import type { IBackupStore } from "./storage/r2.js";
import {
  ArchiveTooLargeError,
  readUploadBudget,
  StorageLimitError,
} from "./storage/upload-budget.js";
import { removeAbandonedDirs } from "./work-dir.js";
import { previousDate, toZagrebDate } from "./zagreb-date.js";

export type IRunDependencies = IImportDependencies & {
  store: Pick<IBackupStore, "listFiles" | "totalBytes" | "putFile">;
  // Absent in tests that only import prices; a null key leaves new products with our model's guess.
  labelling?: { geminiKey: string | null; decide?: typeof decide };
  /** Store pins, after the import; left out where a test has no network. */
  syncPins?: (pool: IImportDependencies["pool"]) => Promise<void>;
  /** Opening hours, after the pins, whose positions the OpenStreetMap step matches against. */
  syncHours?: (pool: IImportDependencies["pool"]) => Promise<void>;
};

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

async function shouldHoldNewerDays(
  deps: IRunDependencies,
  history: { hasHistory: boolean; importedDays: Set<string> },
  pending: ArchiveVersion[],
  index: number,
) {
  const { date } = pending[index]!;
  if (!history.hasHistory || history.importedDays.has(date)) return false;
  if (!pending.slice(index + 1).some((later) => later.date > date))
    return false;
  return (
    (await earlierFailures(deps, date).catch(() => 0)) < HOLD_BACK_ATTEMPTS
  );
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
    try {
      const checkUpload = await readUploadBudget(deps.store);
      log.info("importing archive version", {
        date: version.date,
        updated: version.updated,
      });

      const entry = await importVersion(version, { ...deps, checkUpload });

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
      if (error instanceof StorageLimitError) {
        // Only archive failures count towards skipping a day.
        failures.push(error.message);
        if (
          error instanceof ArchiveTooLargeError &&
          history.importedDays.has(version.date)
        )
          continue;
        break;
      }
      failures.push(`${version.date} (${version.updated}): ${String(error)}`);

      if (await shouldHoldNewerDays(deps, history, pending, index)) {
        log.warn("holding newer days back for a failed day", {
          date: version.date,
        });
        break;
      }
    }
  }

  return { imported, failures };
}

// Read from the database, so a failed run, a restore, a new environment and a rolled back worker all get a rebuild.
async function searchIsStale(pool: IRunDependencies["pool"]): Promise<boolean> {
  const result = await pool.query<{ stale: boolean }>(
    `SELECT coalesce((SELECT max(rebuilt_at) FROM prices.search_state WHERE results_prepared) <
                     greatest((SELECT max(imported_at) FROM prices.archive_version),
                              (SELECT filled_at FROM prices.price_group_state)), true) AS stale`,
  );

  return result.rows[0]!.stale;
}

async function refreshStaleSearch(pool: IRunDependencies["pool"]) {
  if (await searchIsStale(pool)) {
    await refreshSearch(pool);
  }
}

// Loaded at most once a run, and only when there is something to label or check.
function sharedModel() {
  let model: ITypeModel | undefined;

  return () => (model ??= loadTypeModel());
}

// A parser upgrade or interrupted batch needs another pass even on days with no new prices.
async function sizeNew(deps: IRunDependencies): Promise<boolean> {
  try {
    const sized = await sizeChainProducts(deps.pool);

    if (sized > 0) log.info("chain products sized", { sized });

    return true;
  } catch (error) {
    log.warn("chain products not sized", { error: String(error) });

    return false;
  }
}

// Codes only change barcode with an import, and a failed rule must fail neither it nor the other rule.
async function linkByRule(
  deps: IRunDependencies,
  name: string,
  rule: (client: pg.PoolClient) => Promise<number>,
) {
  let client: pg.PoolClient | undefined;

  try {
    client = await deps.pool.connect();

    const linked = await rule(client);

    if (linked > 0) log.info(`${name} linked`, { linked });
  } catch (error) {
    log.warn(`${name} not linked`, { error: String(error) });
  } finally {
    client?.release();
  }
}

// New products only arrive with an import, and a failed labelling must never fail it.
async function labelNew(
  deps: IRunDependencies,
  today: string,
  model: () => ITypeModel,
) {
  if (!deps.labelling) return;

  try {
    const labelled = await labelNewProducts(deps.pool, today, model);

    if (labelled > 0) log.info("new products labelled", { labelled });
  } catch (error) {
    log.warn("new products not labelled", { error: String(error) });
  }
}

// Every run, idle ones too, so a big day's guesses get checked over the following runs.
async function checkLabels(deps: IRunDependencies, model: () => ITypeModel) {
  const key = deps.labelling?.geminiKey;

  if (!key) return;

  try {
    const checked = await checkNightlyLabels(deps.pool, {
      geminiKey: key,
      loadModel: model,
      decide: deps.labelling?.decide,
    });

    if (checked.pair + checked.unconfirmed + checked.left > 0) {
      log.info("new products' types checked", { ...checked });
    }
  } catch (error) {
    log.warn("new products' types not checked", { error: String(error) });
  }
}

async function importPending(
  deps: IRunDependencies,
  model: () => ITypeModel,
): Promise<RunOutcome> {
  const startedAt = deps.now();
  const today = toZagrebDate(startedAt);

  await removeAbandonedDirs(deps.workDir, startedAt);

  const { pending, ...history } = await findPending(deps, today);

  // Before an import too, so the day's prices and their groups reach readers in one transaction.
  await fillStaleGroups(deps.pool, deps.workDir);

  if (pending.length === 0) {
    log.info("no new archive version", { today });

    await sizeNew(deps);
    await refreshStaleSearch(deps.pool);

    return "idle";
  }

  const { imported, failures } = await importAll(pending, history, deps);

  await fillStaleGroups(deps.pool, deps.workDir);

  // Before the search refresh, so one rebuild shows the new prices, links and product types.
  const sized = await sizeNew(deps);
  if (imported.length > 0) {
    // The rules compare sizes, so without them the barcodes wait for the next import.
    if (sized) {
      await linkByRule(deps, "barcode switches", linkSwitches);
      await linkByRule(deps, "barcodes sold side by side", linkTwins);
    }

    await labelNew(deps, today, model);
  }
  await refreshStaleSearch(deps.pool);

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

    // A scheduled import must never publish an unverified version or undo a rollback.
    try {
      const mismatch = await client.query(
        `SELECT 1 WHERE NOT EXISTS (SELECT FROM catalogue.aisle)
           OR EXISTS (SELECT FROM catalogue.aisle WHERE taxonomy_version <> $1)
           OR NOT EXISTS (SELECT FROM catalogue.product_type)
           OR EXISTS (SELECT FROM catalogue.product_type WHERE taxonomy_version <> $1)`,
        [TAXONOMY.version],
      );
      if (mismatch.rowCount)
        throw new Error(
          "Publish the matching catalogue before starting this worker",
        );
    } catch (error) {
      client.release();
      throw error;
    }

    try {
      const links = await syncLinks(client);

      if (links.linked + links.ended > 0) {
        log.info("product links synced", { ...links });
      }

      if (links.blocked.length > 0) {
        log.warn("product links held back by an apart verdict", {
          blocked: links.blocked,
        });
      }
    } catch (error) {
      log.warn("product links not synced", { error: String(error) });
    } finally {
      client.release();
    }

    const model = sharedModel();

    try {
      return await importPending(deps, model);
    } finally {
      await checkLabels(deps, model);
    }
  } finally {
    await lock.release();
    // After the lock, so the daily lookup never holds an import back; pins must never fail the run either.
    await deps
      .syncPins?.(deps.pool)
      .catch((error: unknown) =>
        log.warn("store pins not synced", { error: String(error) }),
      );
    await deps
      .syncHours?.(deps.pool)
      .catch((error: unknown) =>
        log.warn("store hours not synced", { error: String(error) }),
      );
  }
}
