import { mkdir, mkdtemp, readdir, rm, stat } from "node:fs/promises";
import { join } from "node:path";

import type pg from "pg";

import { EXPORTS } from "../backfill/export.js";
import { copyQueryOut } from "../db/copy.js";
import { STORAGE_LIMIT_BYTES, type IBackupStore } from "../storage/r2.js";

export const PREFIX = "history-backup/v1/";

const EVERY_DAYS = 7;
const KEPT = 4;

// Uploaded last, so a copy that holds it is whole.
const LAST_FILE = `${EXPORTS.days.file}.gz`;
const HISTORY_FILE = `${EXPORTS.history.file}.gz`;

// The history only grows, so a clearly smaller copy comes from a database that lost some of it.
const SMALLEST_SHARE = 0.9;

const SCRATCH = "history-backup-";

function dateOf(key: string) {
  return key.slice(PREFIX.length).split("/")[0]!;
}

/** The days that hold a whole copy, oldest first. */
export async function backupDates(store: IBackupStore): Promise<string[]> {
  const files = await store.listFiles(PREFIX);

  return files
    .filter(({ key }) => key.endsWith(`/${LAST_FILE}`))
    .map(({ key }) => dateOf(key))
    .sort();
}

function daysBetween(from: string, to: string) {
  return (Date.parse(to) - Date.parse(from)) / 86_400_000;
}

// A run that failed or was stopped leaves half a copy, which would otherwise stay and fill the storage.
async function dropHalfCopies(store: IBackupStore) {
  const whole = await backupDates(store);

  for (const { key } of await store.listFiles(PREFIX)) {
    if (!whole.includes(dateOf(key))) await store.remove(key);
  }
}

async function dropOld(store: IBackupStore) {
  const old = (await backupDates(store)).slice(0, -KEPT);

  for (const { key } of await store.listFiles(PREFIX)) {
    if (old.includes(dateOf(key))) await store.remove(key);
  }
}

// One snapshot for both files; unsorted, because sorting millions of rows would spill over a gigabyte into the database.
async function exportHistory(pool: pg.Pool, dir: string) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");

    for (const { file, query } of [EXPORTS.history, EXPORTS.days]) {
      await copyQueryOut(client, query, join(dir, `${file}.gz`));
    }

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function refuseShrunk(store: IBackupStore, newest: string, path: string) {
  const previous = (await store.listFiles(`${PREFIX}${newest}/`)).find(
    ({ key }) => key.endsWith(HISTORY_FILE),
  );
  const { size } = await stat(path);

  if (previous && size < previous.size * SMALLEST_SHARE) {
    throw new Error(
      `the history shrank from ${previous.size} to ${size} bytes; is it still waiting to be restored?`,
    );
  }
}

async function upload(store: IBackupStore, dir: string, date: string) {
  for (const name of [HISTORY_FILE, LAST_FILE]) {
    const path = join(dir, name);

    // R2 has no spending cap.
    const used = await store.totalBytes();
    if (used + (await stat(path)).size >= STORAGE_LIMIT_BYTES) {
      throw new Error(
        `price storage holds ${used} bytes, no room for a backup`,
      );
    }

    await store.putFile(`${PREFIX}${date}/${name}`, path, "application/gzip");
  }
}

async function scratchFolder(workDir: string) {
  await mkdir(workDir, { recursive: true });

  // What a killed run left behind; no other backup runs, as the schedule starts one a day.
  for (const name of await readdir(workDir)) {
    if (name.startsWith(SCRATCH))
      await rm(join(workDir, name), { recursive: true, force: true });
  }

  return mkdtemp(join(workDir, SCRATCH));
}

/** Copies the price history to storage once a week: it is the one thing a restore cannot import again without upstream. */
export async function backupHistory(
  pool: pg.Pool,
  store: IBackupStore,
  workDir: string,
  today: string,
): Promise<"made" | "recent" | "empty"> {
  await dropHalfCopies(store);

  const newest = (await backupDates(store)).at(-1);
  const { rowCount } = await pool.query(
    "SELECT 1 FROM prices.chain_price_history LIMIT 1",
  );

  if (!rowCount) {
    if (newest)
      throw new Error(
        "the price history is empty while storage holds a copy of it",
      );

    return "empty";
  }

  if (newest && daysBetween(newest, today) < EVERY_DAYS) return "recent";

  const dir = await scratchFolder(workDir);

  try {
    await exportHistory(pool, dir);
    if (newest) await refuseShrunk(store, newest, join(dir, HISTORY_FILE));
    await upload(store, dir, today);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }

  await dropOld(store);

  return "made";
}
