import { syncTaxonomy } from "./catalogue/taxonomy.js";
import { loadLabels } from "./catalogue/labels.js";
import { createPool } from "./db/pool.js";
import { waitForRunLock } from "./db/run-lock.js";
import { log } from "./log.js";
import { refreshSearch } from "./search/rebuild.js";

// Loads a labelling run's export of product type labels: docs/PRICE-WORKER.md, "Product types and labels".
async function main() {
  const path = process.argv[2];

  if (!path) {
    throw new Error("usage: node dist/load-labels.js <labels.jsonl>");
  }

  const pool = createPool();
  // An import moving codes between keys at the same time would change what a label's key resolves to.
  const lock = await waitForRunLock(pool);

  try {
    const client = await pool.connect();

    try {
      await syncTaxonomy(client);
      log.info("labels loaded", { ...(await loadLabels(client, path)) });
    } finally {
      client.release();
    }

    await refreshSearch(pool);
  } finally {
    await lock.release();
    await pool.end();
  }
}

try {
  await main();
} catch (error) {
  log.error("labels load failed", { error: String(error) });
  process.exitCode = 1;
}
