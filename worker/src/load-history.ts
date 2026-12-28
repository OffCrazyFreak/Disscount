import { resumeBackfill } from "./backfill/resume.js";
import { withClient } from "./db/with-client.js";
import { loadConfig } from "./config.js";
import { createPool } from "./db/pool.js";
import { waitForRunLock } from "./db/run-lock.js";
import { log } from "./log.js";
import { createR2Store } from "./storage/r2.js";

// Adds a backfill's history to this environment, before its own first days: docs/PRICE-WORKER.md, "History from
// before the first import". Run once per environment, after a day of live history.
async function main() {
  const dir = process.argv[2];
  const storage = loadConfig().storage;

  if (!dir || !storage) {
    throw new Error(
      "usage: node dist/load-history.js <backfill folder>, with PRICES_R2_* set",
    );
  }

  const pool = createPool();
  const lock = await waitForRunLock(pool);

  try {
    const uploaded = await withClient(pool, (client) =>
      resumeBackfill(client, dir, createR2Store(storage), [
        storage.endpoint,
        storage.bucket,
      ]),
    );
    log.info("history files uploaded", uploaded);
  } finally {
    await lock.release();
    await pool.end();
  }
}

try {
  await main();
} catch (error) {
  log.error("history load failed", { error: String(error) });
  process.exitCode = 1;
}
