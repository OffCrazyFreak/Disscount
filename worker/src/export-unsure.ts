import { writeFile } from "node:fs/promises";

import { createPool } from "./db/pool.js";
import { unsureProducts, unsureTsv } from "./labelling/unsure.js";
import { log } from "./log.js";

// Writes the products whose type is only our model's guess as a TSV: docs/PRICE-WORKER.md, "Nightly labelling".
async function main() {
  const [path, limit] = process.argv.slice(2);

  if (!path || (limit !== undefined && !/^\d+$/.test(limit))) {
    throw new Error("usage: node dist/export-unsure.js <unsure.tsv> [limit]");
  }

  const pool = createPool();

  try {
    const client = await pool.connect();

    try {
      const rows = await unsureProducts(
        client,
        limit === undefined ? null : Number(limit),
      );

      await writeFile(path, unsureTsv(rows) + "\n");
      log.info("unsure products written", { products: rows.length, path });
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
  log.error("unsure products export failed", { error: String(error) });
  process.exitCode = 1;
}
