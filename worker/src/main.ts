import type pg from "pg";

import { fetchArchiveList } from "./archive/list.js";
import { availabilityDrops } from "./availability-drops.js";
import { createPool } from "./db/pool.js";
import { loadConfig } from "./config.js";
import { pingHealthcheck } from "./healthcheck.js";
import { historyGaps, importedDates } from "./ledger.js";
import { log } from "./log.js";
import { offlineIsOld } from "./offline/offline-age.js";
import { writeOfflineFiles } from "./offline/write-offline-files.js";
import { stalePrices } from "./price-freshness.js";
import { runOnce } from "./run.js";
import { syncHours } from "./stores/hours/sync/run-hours-sync.js";
import { syncPins } from "./stores/sync/run-pin-sync.js";
import { createR2Store } from "./storage/r2.js";
import { toZagrebDate } from "./zagreb-date.js";

// The prices-work volume in docker-compose.images.yml.
const WORK_DIR = "/work";

// The prices-offline volume, which the price API's gateway serves.
const OFFLINE_DIR = "/offline";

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

// Its own check, red for a week after a chain stops flagging availability, which the import then reads as available.
async function reportAvailabilityDrops(
  pool: pg.Pool,
  pingKey: string | undefined,
) {
  const chains = await availabilityDrops(pool);

  if (chains.length > 0) {
    log.warn("chains stopped publishing availability", { chains });
  }

  await ping(
    pingKey,
    chains.length > 0 ? "fail" : "success",
    AVAILABILITY_CHECK,
  );
}

// Its own check: when upstream stops publishing, a run finds nothing new and still reports green.
async function reportStalePrices(pool: pg.Pool, pingKey: string | undefined) {
  const now = new Date();
  const stale = [
    ...(await stalePrices(pool, toZagrebDate(now))),
    ...((await offlineIsOld(OFFLINE_DIR, now)) ? ["offline"] : []),
  ];

  if (stale.length > 0) {
    log.warn("shoppers see old data", { stale });
  }

  await ping(pingKey, stale.length > 0 ? "fail" : "success", FRESHNESS_CHECK);
}

async function main() {
  // Read before the settings are checked, so a refused setting still sends a fail ping.
  const pingKey = process.env.BACKUP_HEALTHCHECKS_PING_KEY || undefined;

  try {
    const config = loadConfig();

    if (!config.storage) {
      log.info("prices storage off: PRICES_R2_* is blank, nothing to do");
      return;
    }

    // A statement past an hour is a bad plan (a whole first import takes 47 minutes): failing the run beats hanging.
    const pool = createPool("60min");
    let outcome;

    try {
      outcome = await runOnce({
        store: createR2Store(config.storage),
        pool,
        workDir: WORK_DIR,
        now: () => new Date(),
        fetchArchiveList: () => fetchArchiveList(),
        labelling: { geminiKey: config.geminiKey },
        writeOffline: (offlinePool) =>
          writeOfflineFiles({
            pool: offlinePool,
            workDir: WORK_DIR,
            offlineDir: OFFLINE_DIR,
            now: new Date(),
          }),
        syncPins: (pinPool) =>
          syncPins(pinPool, {
            geoapifyApiKey: config.geoapifyApiKey,
            workDir: WORK_DIR,
          }),
        syncHours,
      });

      log.info("run finished", { outcome });
    } finally {
      // Also after a failed run, which is when a day may just have been skipped; its own failure is only logged.
      if (outcome !== "busy") {
        await reportHistoryGaps(pool, pingKey).catch((error: unknown) =>
          log.warn("history gap check failed", { error: String(error) }),
        );
        await reportAvailabilityDrops(pool, pingKey).catch((error: unknown) =>
          log.warn("availability check failed", { error: String(error) }),
        );
        await reportStalePrices(pool, pingKey).catch((error: unknown) =>
          log.warn("freshness check failed", { error: String(error) }),
        );
      }
      await pool.end();
    }

    // No ping while a history load holds the lock: if it never ends, healthchecks.io alerts on the missing pings.
    if (outcome !== "busy") {
      await ping(pingKey, "success");
    }
  } catch (error) {
    log.error("run failed", { error: String(error) });
    await ping(pingKey, "fail");
    process.exitCode = 1;
  }
}

await main();
