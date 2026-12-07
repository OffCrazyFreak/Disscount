import { rm } from "node:fs/promises";
import { join } from "node:path";

import { fetchArchiveList } from "./archive/list.js";
import { createPool } from "./db/pool.js";
import { waitForRunLock } from "./db/run-lock.js";
import { log } from "./log.js";
import { applyFirstBarcodes } from "./seed/apply-first-barcodes.js";
import { openReplay, replayProducts } from "./seed/replay-products.js";
import { toZagrebDate } from "./zagreb-date.js";

// The prices-work volume; a stopped replay resumes from its file there.
const REPLAY_DIR = join("/work", "replay");

// Days the daily import already holds keep the links it made; older days are replayed. Their archives no longer change.
async function replayBefore(pool: ReturnType<typeof createPool>) {
  const { rows } = await pool.query<{ first: string | null }>(
    "SELECT to_char(min(data_date), 'YYYY-MM-DD') AS first FROM prices.archive_version",
  );

  return rows[0]?.first ?? toZagrebDate(new Date());
}

// Run once per environment: docs/PRICE-WORKER.md, "Barcodes from before the first import".
async function main() {
  const pool = createPool();
  const lock = await waitForRunLock(pool);

  try {
    const before = await replayBefore(pool);
    const archives = (await fetchArchiveList()).filter(
      (archive) => archive.date < before,
    );
    const replay = await openReplay(REPLAY_DIR);

    try {
      log.info("replaying archive products", { before, days: archives.length });
      await replayProducts(replay.duck, REPLAY_DIR, archives);

      const client = await pool.connect();

      try {
        const counts = await applyFirstBarcodes(
          client,
          replay.duck,
          REPLAY_DIR,
        );

        log.info("first barcodes applied", counts);
      } finally {
        client.release();
      }
    } finally {
      replay.close();
    }

    await rm(REPLAY_DIR, { recursive: true, force: true });
  } finally {
    await lock.release();
    await pool.end();
  }
}

try {
  await main();
} catch (error) {
  log.error("replay failed", { error: String(error) });
  process.exitCode = 1;
}
