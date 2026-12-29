import type pg from "pg";

import { loadConfig } from "../../../config.js";
import { createPool } from "../../../db/pool.js";
import { tryNamingLock, waitForRunLock } from "../../../db/run-lock.js";
import { pingHealthcheck } from "../../../healthcheck.js";
import { log } from "../../../log.js";
import { rebuildSearch } from "../../../search/rebuild.js";
import { toZagrebDate } from "../../../zagreb-date.js";

import { cleanNewNames } from "./clean-new-names.js";
import { hasReleaseLoad } from "./night.js";

const CHECK = "pingai-prices-names";

// The import's lock only for the rebuild, so asking the model never holds prices back.
async function showNames(pool: pg.Pool) {
  const lock = await waitForRunLock(pool);

  try {
    const client = await pool.connect();

    try {
      await rebuildSearch(client);
    } finally {
      client.release();
    }
  } finally {
    await lock.release();
  }
}

/** "success" or "fail" for the alert; null while there is nothing to tell yet. */
async function run(pool: pg.Pool, geminiKey: string) {
  if (!(await hasReleaseLoad(pool))) return null;

  const lock = await tryNamingLock(pool);

  if (!lock) return null;

  try {
    const result = await cleanNewNames(pool, toZagrebDate(new Date()), {
      geminiKey,
      signal: lock.signal,
    });
    const { outcome, passed, held } = result;

    if (outcome === "idle") return "success";

    if (outcome === "saved") {
      log.info("new product names cleaned", { passed, held });
      if (passed > 0) await showNames(pool);
      return "success";
    }

    log.warn("new product names not cleaned", { outcome, passed, held });
    // Every run of a blocked day, so a rebuild that failed cannot leave its names shown.
    if (result.outcome === "blocked") await showNames(pool);

    return outcome === "retry" ? null : "fail";
  } finally {
    await lock.release();
  }
}

// Its own job, because one request takes minutes and an import must not wait for it.
async function main() {
  const pingKey = process.env.BACKUP_HEALTHCHECKS_PING_KEY || undefined;
  let outcome: "success" | "fail" | null = "fail";

  try {
    const { storage, geminiKey } = loadConfig();

    if (!storage || !geminiKey) return;

    const pool = createPool("20min");

    try {
      outcome = await run(pool, geminiKey);
    } finally {
      await pool.end();
    }
  } catch (error) {
    log.error("new product names not cleaned", { error: String(error) });
    process.exitCode = 1;
  }

  if (pingKey && outcome) await pingHealthcheck(pingKey, outcome, CHECK);
}

await main();
