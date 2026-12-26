import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { createGunzip } from "node:zlib";

import type pg from "pg";

import { EXPORTS } from "../backfill/export.js";
import type { IBackupStore } from "../storage/r2.js";

import { backupDates, PREFIX } from "./backup.js";

/** Puts a copy where load-history looks for it. */
export async function fetchHistoryBackup(
  store: IBackupStore,
  dir: string,
  date?: string,
): Promise<string> {
  const dates = await backupDates(store);
  const chosen = date ?? dates.at(-1);

  if (!chosen || !dates.includes(chosen)) {
    throw new Error(
      `no history backup for that day; there are: ${dates.join(", ") || "none"}`,
    );
  }

  const folder = join(dir, "history");

  await mkdir(dir, { recursive: true });
  // It has to be new, so files of two days or of two restores running at once never mix.
  await mkdir(folder);

  try {
    for (const { file } of [EXPORTS.history, EXPORTS.days]) {
      const packed = join(folder, `${file}.gz`);

      await store.getFile(`${PREFIX}${chosen}/${file}.gz`, packed);
      await pipeline(
        createReadStream(packed),
        createGunzip(),
        createWriteStream(join(folder, file)),
      );
      await rm(packed);
    }
  } catch (error) {
    await rm(folder, { recursive: true, force: true });
    throw error;
  }

  return chosen;
}

/** Chains of the copy this database does not have yet, whose history a load would leave out for good. */
export async function missingChains(
  pool: pg.Pool,
  dir: string,
): Promise<string[]> {
  const days = await readFile(join(dir, "history", EXPORTS.days.file), "utf8");
  const wanted = new Set(
    days
      .split("\n")
      .slice(1)
      .filter(Boolean)
      .map((line) => line.split(",")[0]!),
  );
  const { rows } = await pool.query<{ code: string }>(
    "SELECT code FROM prices.chain",
  );

  for (const { code } of rows) wanted.delete(code);

  return [...wanted].sort();
}
