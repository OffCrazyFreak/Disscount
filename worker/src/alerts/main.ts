import { createPool } from "../db/pool.js";
import { tryAlertLock, tryRunLock } from "../db/run-lock.js";
import { pingHealthcheck } from "../healthcheck.js";
import { log } from "../log.js";
import { findAlerts } from "./find-alerts.js";

const CHECK = "pingai-price-alerts";

// An import commits its prices before it joins changed barcodes, so a version is ready only once no writer runs.
async function isImportRunning(pool: ReturnType<typeof createPool>) {
  const lock = await tryRunLock(pool);

  await lock?.release();

  return lock === null;
}

async function run() {
  const pool = createPool("5min");

  try {
    const lock = await tryAlertLock(pool);

    if (!lock) return;

    try {
      if (await isImportRunning(pool)) return;

      const found = await findAlerts(pool);

      if (found) log.info("price alerts found", { ...found });
    } finally {
      await lock.release();
    }
  } finally {
    await pool.end();
  }
}

const pingKey = process.env.BACKUP_HEALTHCHECKS_PING_KEY;

try {
  await run();
  if (pingKey) await pingHealthcheck(pingKey, "success", CHECK);
} catch (error) {
  log.error("price alerts failed", { error: String(error) });
  if (pingKey) await pingHealthcheck(pingKey, "fail", CHECK);
  process.exitCode = 1;
}
