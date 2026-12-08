import { join } from "node:path";

import { loadBackfill } from "./backfill/load.js";
import { uploadBackfill } from "./backfill/upload.js";
import { loadConfig } from "./config.js";
import { createPool } from "./db/pool.js";
import { waitForRunLock } from "./db/run-lock.js";
import { importedDates } from "./ledger.js";
import { log } from "./log.js";
import { createR2Store } from "./storage/r2.js";

// Adds a backfill's history to this environment, before its own first days: docs/PRICE-WORKER.md, "History from
// before the first import". Run once per environment, after the first-barcode replay and a day of live history.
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
    const client = await pool.connect();

    try {
      log.info(
        "history loaded",
        await loadBackfill(client, join(dir, "history")),
      );
    } finally {
      client.release();
    }

    const [firstImported] = await importedDates(pool);
    const uploaded = await uploadBackfill(
      createR2Store(storage),
      join(dir, "r2"),
      firstImported!,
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
