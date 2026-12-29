import type pg from "pg";

import { fetchArchiveList } from "./archive/list.js";
import { availabilityDrops } from "./availability-drops.js";
import { trySearchPreparationLock } from "./db/run-lock.js";
import { createPool } from "./db/pool.js";
import { loadConfig } from "./config.js";
import { pingHealthcheck } from "./healthcheck.js";
import { historyGaps, importedDates } from "./ledger.js";
import { log } from "./log.js";
import { OFFLINE_DIR, WORK_DIR } from "./volumes.js";
import { offlineIsOld } from "./offline/offline-age.js";
import { stalePrices, stalledChains } from "./price-freshness.js";
import { runOnce } from "./run.js";
import {
  flushSentry,
  reportFailure,
  sendChanges,
  startSentry,
} from "./sentry.js";
import { readSearchAddresses } from "./search/prepare/search-addresses.js";
import { prepareSearches } from "./search/prepare/prepare-searches.js";
import { syncHours } from "./stores/hours/sync/run-hours-sync.js";
import { syncPins } from "./stores/sync/run-pin-sync.js";
import { createR2Store } from "./storage/r2.js";
import { sendOutbox } from "./upstream/outbox.js";
import {
  noteApiChanges,
  notePriceFileChanges,
} from "./upstream/report-changes.js";
import { toZagrebDate } from "./zagreb-date.js";

const HISTORY_CHECK = "pingai-prices-history";
const AVAILABILITY_CHECK = "pingai-prices-availability";
const FRESHNESS_CHECK = "pingai-prices-freshness";

async function ping(
  pingKey: string | undefined,
  outcome: "success" | "fail",
  check?: string,
) {
  if (pingKey) {
    await pingHealthcheck(pingKey, outcome, check);
  }
}

// Its own check, so a day skipped for good stays red until it is imported, while the run itself reports green.
async function reportHistoryGaps(pool: pg.Pool, pingKey: string | undefined) {
  const gaps = historyGaps(await fetchArchiveList(), await importedDates(pool));

  if (gaps.length > 0) {
    log.warn("price history is missing days", { gaps });
  }

  await ping(pingKey, gaps.length > 0 ? "fail" : "success", HISTORY_CHECK);
}

// Its own check, red for about a week after one chain stops flagging availability, which the import then reads as
// available, or stops publishing at all.
async function reportChainProblems(pool: pg.Pool, pingKey: string | undefined) {
  const unflagged = await availabilityDrops(pool);
  const stalled = await stalledChains(pool);

  if (unflagged.length > 0) {
    log.warn("chains stopped publishing availability", { chains: unflagged });
  }

  if (stalled.length > 0) {
    log.warn("chains stopped publishing prices", { chains: stalled });
  }

  await ping(
    pingKey,
    unflagged.length + stalled.length > 0 ? "fail" : "success",
    AVAILABILITY_CHECK,
  );
}

// Its own check: when upstream stops publishing, a run finds nothing new and still reports green.
async function reportStalePrices(pool: pg.Pool, pingKey: string | undefined) {
  const now = new Date();
  const stale = [
    ...(await stalePrices(pool, toZagrebDate(now))),
    ...((await offlineIsOld(OFFLINE_DIR, now).catch(() => true))
      ? ["offline"]
      : []),
  ];

  if (stale.length > 0) {
    log.warn("shoppers see old data", { stale });
  }

  await ping(pingKey, stale.length > 0 ? "fail" : "success", FRESHNESS_CHECK);
}

async function reportUpstreamChanges() {
  await noteApiChanges(WORK_DIR).catch((error: unknown) =>
    log.warn("API description check failed", { error: String(error) }),
  );
  await sendOutbox(WORK_DIR, sendChanges).catch((error: unknown) =>
    log.warn("reporting upstream changes failed", { error: String(error) }),
  );
}

/** A check that fails is only logged, so it neither fails the run nor stops the others. */
async function runChecks(pool: pg.Pool, pingKey: string | undefined) {
  await reportHistoryGaps(pool, pingKey).catch((error: unknown) =>
    log.warn("history gap check failed", { error: String(error) }),
  );
  await reportChainProblems(pool, pingKey).catch((error: unknown) =>
    log.warn("availability check failed", { error: String(error) }),
  );
  await reportStalePrices(pool, pingKey).catch((error: unknown) =>
    log.warn("freshness check failed", { error: String(error) }),
  );
  await reportUpstreamChanges();
}

// After the pings, since it takes minutes, and after a failed run too, whose good days have a new search already.
async function prepareLikelySearches() {
  const addresses = readSearchAddresses(process.env);

  if (!addresses) {
    log.info("no searches prepared: no valid NEXT_PUBLIC_PRICE_API_URL");
    return;
  }

  const pool = createPool();

  try {
    const lock = await trySearchPreparationLock(pool);
    if (!lock) return;

    try {
      await prepareSearches(addresses, { workDir: WORK_DIR });
    } finally {
      await lock.release();
    }
  } finally {
    await pool.end();
  }
}

async function main() {
  let shouldPrepare = false;
  // Read before the settings are checked, so a refused setting still sends a fail ping.
  const pingKey = process.env.BACKUP_HEALTHCHECKS_PING_KEY || undefined;

  startSentry();

  try {
    const config = loadConfig();

    if (!config.storage) {
      log.info("prices storage off: PRICES_R2_* is blank, nothing to do");
      return;
    }

    // A statement past an hour is a bad plan (a whole first import takes 47 minutes): failing the run beats hanging.
    const pool = createPool("60min");
    let outcome;
    shouldPrepare = true;

    try {
      outcome = await runOnce({
        store: createR2Store(config.storage),
        pool,
        workDir: WORK_DIR,
        now: () => new Date(),
        fetchArchiveList: () => fetchArchiveList(),
        labelling: { geminiKey: config.geminiKey },
        syncPins: (pinPool) =>
          syncPins(pinPool, {
            geoapifyApiKey: config.geoapifyApiKey,
            workDir: WORK_DIR,
          }),
        syncHours,
        notePriceFileChanges: (csvDir, chains) =>
          notePriceFileChanges(WORK_DIR, csvDir, chains),
      });

      shouldPrepare = outcome !== "busy";
      log.info("run finished", { outcome });
    } finally {
      // Also after a failed run, which is when a day may just have been skipped.
      if (outcome !== "busy") {
        await runChecks(pool, pingKey);
      }
      await pool.end();
    }

    // No ping while a history load holds the lock: if it never ends, healthchecks.io alerts on the missing pings.
    if (outcome !== "busy") {
      await ping(pingKey, "success");
    }
  } catch (error) {
    log.error("run failed", { error: String(error) });
    reportFailure(error);
    await flushSentry();
    await ping(pingKey, "fail");
    process.exitCode = 1;
  }

  if (shouldPrepare) {
    await prepareLikelySearches().catch((error: unknown) =>
      log.warn("likely searches not prepared", { error: String(error) }),
    );
  }
}

/** A pipe takes long lines in pieces, and an exit in between cuts them off. */
function drain(stream: NodeJS.WriteStream) {
  return new Promise<void>((resolve) => stream.write("", () => resolve()));
}

await main();
await Promise.all([drain(process.stdout), drain(process.stderr)]);

// A report Sentry never answers keeps its connection open, and the next scheduled run waits for this one to end.
process.exit();
