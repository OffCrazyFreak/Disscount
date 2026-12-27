import { readFile } from "node:fs/promises";
import { stageNames, switchNames } from "./catalogue/names/batches.js";
import { createPool } from "./db/pool.js";
import { waitForRunLock } from "./db/run-lock.js";
import { log } from "./log.js";
import { rebuildSearch } from "./search/rebuild.js";

async function main() {
  const [action, id, path, audit, ...rest] = process.argv.slice(2);
  if (
    !action ||
    !id ||
    !/^[a-zA-Z0-9._-]{1,100}$/.test(id) ||
    rest.length ||
    (action === "stage"
      ? !path || !audit
      : !["activate", "rollback"].includes(action) || path !== undefined)
  ) {
    throw new Error(
      "usage: load-names stage ID names.jsonl audit.json | activate ID | rollback ID",
    );
  }
  if (!/[-_]dev$/.test(process.env.PRICES_R2_BUCKET ?? ""))
    throw new Error("Name batches are limited to the dev worker");
  const pool = createPool("20min");
  try {
    const target = await pool.query(
      "SELECT FROM catalogue.product_name_approval WHERE database_name=current_database() LIMIT 1",
    );
    if (!target.rowCount && action !== "rollback")
      throw new Error("No dev approval in target database");
    const lock = await waitForRunLock(pool);
    try {
      const client = await pool.connect();
      try {
        if (action === "stage" && path && audit) {
          const count = await stageNames(
            client,
            id,
            path,
            JSON.parse(await readFile(audit, "utf8")),
          );
          log.info("names staged", { id, count });
        } else {
          const counts = await rebuildSearch(client, () =>
            switchNames(client, id, action === "activate"),
          );
          log.info("name batch changed", { id, action, ...counts });
        }
      } finally {
        client.release();
      }
    } finally {
      await lock.release();
    }
  } finally {
    await pool.end();
  }
}
try {
  await main();
} catch (error) {
  log.error("name batch failed", { error: String(error) });
  process.exitCode = 1;
}
