import { writeFile } from "node:fs/promises";

import { candidatesTsv, linkCandidates } from "./catalogue/link-candidates.js";
import { createPool } from "./db/pool.js";
import { log } from "./log.js";

// Writes the barcode switches nobody has reviewed as a TSV: docs/PRICE-WORKER.md, "Product links".
async function main() {
  const path = process.argv[2];

  if (!path) {
    throw new Error("usage: node dist/link-candidates.js <candidates.tsv>");
  }

  const pool = createPool();

  try {
    const client = await pool.connect();

    try {
      const candidates = await linkCandidates(client);

      await writeFile(path, candidatesTsv(candidates) + "\n");
      log.info("link candidates written", {
        candidates: candidates.length,
        path,
      });
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
}

try {
  await main();
} catch (error) {
  log.error("link candidates failed", { error: String(error) });
  process.exitCode = 1;
}
