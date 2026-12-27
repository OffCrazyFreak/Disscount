import { rm } from "node:fs/promises";
import { join } from "node:path";

import type pg from "pg";

import { copyFileIn } from "../../db/copy.js";
import { latestImportedVersion } from "../../ledger.js";
import { log } from "../../log.js";
import { createImportDir } from "../../work-dir.js";
import { ensureStateMatches } from "../rebuild-state.js";
import { openState } from "../state.js";

import { exportAllGroups, GROUP_COLUMNS } from "./collect-groups.js";
import { groupsAreBehind, saveGroupsVersion } from "./group-state.js";

// DELETE, because TRUNCATE would block every reader and the worker's login may not run it.
async function replaceAllGroups(
  client: pg.PoolClient,
  path: string,
  version: string,
) {
  await client.query("BEGIN");

  try {
    await client.query("DELETE FROM prices.price_group");
    await copyFileIn(client, "prices.price_group", GROUP_COLUMNS, path);
    await saveGroupsVersion(client, version, true);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

async function fillGroups(
  client: pg.PoolClient,
  workDir: string,
  version: string,
) {
  const dir = await createImportDir(workDir, version.slice(0, 10));

  try {
    const path = join(dir, "price-groups.csv");
    const state = await openState(workDir);

    try {
      await ensureStateMatches(client, state.duck, dir);
      await exportAllGroups(state.duck, path);
    } finally {
      state.close();
    }

    await replaceAllGroups(client, path, version);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * Fills the groups from the disk copy when they miss the newest imported version, as after the deploy that added
 * them. A failure is only logged: the import stands without them, and the next run tries again.
 */
export async function fillStaleGroups(pool: pg.Pool, workDir: string) {
  let client: pg.PoolClient | undefined;

  try {
    client = await pool.connect();

    if (!(await groupsAreBehind(client))) return;

    const version = (await latestImportedVersion(client))!;

    log.info("filling the price groups", { version });
    await fillGroups(client, workDir, version);
    log.info("price groups filled", { version });
  } catch (error) {
    log.error("price groups not filled", { error: String(error) });
  } finally {
    client?.release();
  }
}
