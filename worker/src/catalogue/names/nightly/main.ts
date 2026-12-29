import type pg from "pg";

import { loadConfig } from "../../../config.js";
import { createPool } from "../../../db/pool.js";
import { tryNamingLock, waitForRunLock } from "../../../db/run-lock.js";
import { pingHealthcheck } from "../../../healthcheck.js";
import { log } from "../../../log.js";
import { rebuildSearch } from "../../../search/rebuild.js";
import { toZagrebDate } from "../../../zagreb-date.js";

import { cleanNewNames } from "./clean-new-names.js";
import { hasReleaseLoad, isSearchBehind } from "./night.js";

const CHECK = "pingai-prices-names";

// The import's lock only for the rebuild, so asking the model never holds prices back.
async function showNames(pool: pg.Pool) {
  const lock = await waitForRunLock(pool);

  try {
    // On the lock's own connection, so losing the lock also ends the rebuild.
    await rebuildSearch(lock.client);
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
    // Also when the run fails, since a refused key can follow names already saved or hidden.
    const { outcome, passed, held } = await cleanNewNames(
      pool,
      toZagrebDate(new Date()),
      { geminiKey, signal: lock.signal },
    ).finally(async () => {
      if (await isSearchBehind(pool)) await showNames(pool);
    });

    if (outcome === "idle") return "success";

    if (outcome === "saved") {
      log.info("new product names cleaned", { passed, held });
      return "success";
    }

    log.warn("new product names not cleaned", { outcome, passed, held });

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
