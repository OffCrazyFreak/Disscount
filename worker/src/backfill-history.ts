import { mkdir } from "node:fs/promises";
import { join } from "node:path";

import { fetchArchiveList } from "./archive/list.js";
import { exportBackfill } from "./backfill/export.js";
import { createPool } from "./db/pool.js";
import { importVersion } from "./import-version.js";
import { importedDates } from "./ledger.js";
import { log } from "./log.js";
import { createDirectoryStore } from "./storage/directory-store.js";

// Replays every archive through the import into an empty, throwaway prices database, keeping only the chain price
// history, the ledger and the per-store day files: docs/PRICE-WORKER.md, "History from before the first import".
// A stopped run resumes at the first day its database lacks.
async function main() {
  const out = process.argv[2];

  if (!out) {
    throw new Error("usage: node dist/backfill-history.js <output folder>");
  }

  const pool = createPool();

  try {
    const { rows } = await pool.query(
      "SELECT 1 FROM prices.current_price LIMIT 1",
    );

    if (rows.length > 0) {
      throw new Error(
        "this database holds current prices; the backfill needs an empty, throwaway one",
      );
    }

    const archives = (await fetchArchiveList()).sort((a, b) =>
      a.date.localeCompare(b.date),
    );
    const newestDone = (await importedDates(pool)).at(-1) ?? "";
    const deps = {
      store: createDirectoryStore(join(out, "r2")),
      pool,
      workDir: join(out, "work"),
      now: () => new Date(),
      fetchArchiveList: async () => archives,
      historyOnly: true,
    };

    // Days go in order on one disk copy, so a day the list showed only after a later one was imported stays out.
    for (const version of archives.filter((day) => day.date > newestDone)) {
      const started = Date.now();

      await importVersion(version, deps);
      log.info("backfilled", {
        date: version.date,
        seconds: Math.round((Date.now() - started) / 1000),
      });
    }

    await mkdir(join(out, "history"), { recursive: true });
    await exportBackfill(pool, join(out, "history"));
  } finally {
    await pool.end();
  }
}

try {
  await main();
} catch (error) {
  log.error("backfill failed", { error: String(error) });
  process.exitCode = 1;
}
