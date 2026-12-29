import { mkdir, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";

import type pg from "pg";

import { EXPORTS } from "../backfill/export.js";
import { copyQueryOut } from "../db/copy.js";
import { tryHistoryBackupLock, waitForRunLock } from "../db/run-lock.js";
import { STORAGE_LIMIT_BYTES, type IBackupStore } from "../storage/r2.js";
import { removeAbandonedDirs } from "../work-dir.js";

export const PREFIX = "history-backup/v1/";

const EVERY_DAYS = 7;
const KEPT = 4;

// Uploaded last, so a copy that holds it is whole.
const LAST_FILE = `${EXPORTS.days.file}.gz`;
const HISTORY_FILE = `${EXPORTS.history.file}.gz`;

// The history only grows, so clearly fewer rows come from a database that lost some of it.
const SMALLEST_SHARE = 0.9;

// The count is in the name, since the size of an unsorted copy changes with the order of its rows.
const ROWS_FILE = "rows-";

function dateOf(key: string) {
  return key.slice(PREFIX.length).split("/")[0]!;
}

/** The days that hold a whole copy. */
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
async function exportHistory(pool: pg.Pool, dir: string): Promise<number> {
  const client = await pool.connect();

  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");

    const { history, days } = EXPORTS;
    const rows = await copyQueryOut(
      client,
      history.query,
      join(dir, HISTORY_FILE),
    );

    await copyQueryOut(client, days.query, join(dir, LAST_FILE));
    await client.query("COMMIT");
    client.release();

    return rows;
  } catch (error) {
    // A connection left in the middle of a COPY never runs a ROLLBACK, so it is closed instead.
    client.release(true);
    throw error;
  }
}

async function refuseShrunk(store: IBackupStore, newest: string, rows: number) {
  const prefix = `${PREFIX}${newest}/${ROWS_FILE}`;
  const [marker] = await store.listFiles(prefix);
  const previous = Number(marker?.key.slice(prefix.length) ?? 0);

  if (rows < previous * SMALLEST_SHARE) {
    throw new Error(
      `the history shrank from ${previous} to ${rows} rows; is it still waiting to be restored?`,
    );
  }
}

async function upload(
  store: IBackupStore,
  dir: string,
  date: string,
  rows: number,
) {
  const marker = `${ROWS_FILE}${rows}`;

  await writeFile(join(dir, marker), "");

  const names = [HISTORY_FILE, marker, LAST_FILE];
  let adding = 0;

  for (const name of names) adding += (await stat(join(dir, name))).size;

  // R2 has no spending cap.
  const used = await store.totalBytes();
  if (used + adding >= STORAGE_LIMIT_BYTES) {
    throw new Error(`price storage holds ${used} bytes, no room for a backup`);
  }

  for (const name of names) {
    await store.putFile(
      `${PREFIX}${date}/${name}`,
      join(dir, name),
      "application/octet-stream",
    );
  }
}

async function scratchFolder(workDir: string) {
  await mkdir(workDir, { recursive: true });
  await removeAbandonedDirs(workDir, new Date());

  return mkdtemp(join(workDir, "history-backup-"));
}

async function backup(
  pool: pg.Pool,
  store: IBackupStore,
  workDir: string,
  today: string,
): Promise<"made" | "recent" | "empty"> {
  await dropHalfCopies(store);
  // Before anything can return or fail, so an interrupted cleanup is finished by the next run.
  await dropOld(store);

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
    const rows = await exportHistory(pool, dir);

    if (newest) await refuseShrunk(store, newest, rows);
    // Only the size check and upload compete with imports for the same free space.
    const lock = await waitForRunLock(pool);
    try {
      await upload(store, dir, today, rows);
    } finally {
      await lock.release();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }

  await dropOld(store);

  return "made";
}

/** Copies the price history to storage once a week: it is the one thing a restore cannot import again without upstream. */
export async function backupHistory(
  pool: pg.Pool,
  store: IBackupStore,
  workDir: string,
  today: string,
): Promise<"made" | "recent" | "empty" | "running"> {
  const lock = await tryHistoryBackupLock(pool);
  if (!lock) return "running";

  try {
    return await backup(pool, store, workDir, today);
  } finally {
    await lock.release();
  }
}
