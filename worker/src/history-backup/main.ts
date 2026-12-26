import { loadConfig } from "../config.js";
import { createPool } from "../db/pool.js";
import { pingHealthcheck } from "../healthcheck.js";
import { log } from "../log.js";
import { createR2Store } from "../storage/r2.js";
import { WORK_DIR } from "../volumes.js";
import { toZagrebDate } from "../zagreb-date.js";

import { backupHistory } from "./backup.js";

const CHECK = "pingai-prices-history-backup";

async function main() {
  const pingKey = process.env.BACKUP_HEALTHCHECKS_PING_KEY || undefined;

  try {
    const { storage } = loadConfig();

    if (!storage) {
      log.info("prices storage off: PRICES_R2_* is blank, nothing to do");
      return;
    }

    const pool = createPool("30min");

    try {
      const outcome = await backupHistory(
        pool,
        createR2Store(storage),
        WORK_DIR,
        toZagrebDate(new Date()),
      );

      log.info("history backup", { outcome });
      // The run that holds the lock reports for itself.
      if (outcome === "running") return;
    } finally {
      await pool.end();
    }

    if (pingKey) await pingHealthcheck(pingKey, "success", CHECK);
  } catch (error) {
    log.error("history backup failed", { error: String(error) });
    process.exitCode = 1;

    if (pingKey) await pingHealthcheck(pingKey, "fail", CHECK);
  }
}

await main();
