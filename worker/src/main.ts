import { fetchArchiveList } from "./archive/list.js";
import { createPool } from "./db/pool.js";
import { loadConfig } from "./config.js";
import { pingHealthcheck } from "./healthcheck.js";
import { log } from "./log.js";
import { runOnce } from "./run.js";
import { createR2Store } from "./storage/r2.js";

// The prices-work volume in docker-compose.images.yml.
const WORK_DIR = "/work";

async function ping(pingKey: string | undefined, outcome: "success" | "fail") {
  if (pingKey) {
    await pingHealthcheck(pingKey, outcome);
  }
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

    const pool = createPool();
    let outcome;

    try {
      outcome = await runOnce({
        store: createR2Store(config.storage),
        pool,
        workDir: WORK_DIR,
        now: () => new Date(),
        fetchArchiveList: () => fetchArchiveList(),
      });

      log.info("run finished", { outcome });
    } finally {
      await pool.end();
    }

    // No ping while a replay holds the lock: if it never ends, healthchecks.io alerts on the missing pings.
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
