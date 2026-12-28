import { createPool } from "../db/pool.js";
import { waitForRunLock } from "../db/run-lock.js";
import { log } from "../log.js";
import { OFFLINE_DIR, WORK_DIR } from "../volumes.js";

import { isWriteDue, writeOfflineFiles } from "./write-offline-files.js";

// Its own job, because an import's memory is only given back when its process ends. Its failure shows in the
// freshness check, once the files are two days old.
async function main() {
  const pool = createPool("30min");

  try {
    const input = {
      pool,
      workDir: WORK_DIR,
      offlineDir: OFFLINE_DIR,
      now: new Date(),
    };
    if (!(await isWriteDue(input))) return;

    // The import's lock, since both open the disk copy of the prices and together would not fit in memory. It waits,
    // because checking new products' types can keep the lock most of every half hour.
    const lock = await waitForRunLock(pool);

    try {
      await writeOfflineFiles(input);
    } finally {
      await lock.release();
    }
  } catch (error) {
    log.error("offline files not written", { error: String(error) });
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

await main();
