import { loadConfig } from "./config.js";
import { fetchHistoryBackup } from "./history-backup/fetch.js";
import { log } from "./log.js";
import { createR2Store } from "./storage/r2.js";

// Fetches a history backup for load-history: docs/PRICE-WORKER.md, "History backup".
async function main() {
  const [dir, date] = process.argv.slice(2);
  const { storage } = loadConfig();

  if (!dir || !storage) {
    throw new Error(
      "usage: node dist/history-restore.js <folder> [date], with PRICES_R2_* set",
    );
  }

  log.info("history backup fetched", {
    date: await fetchHistoryBackup(createR2Store(storage), dir, date),
  });
}

try {
  await main();
} catch (error) {
  log.error("history restore failed", { error: String(error) });
  process.exitCode = 1;
}
