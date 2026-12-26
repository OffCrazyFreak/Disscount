import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { createGunzip } from "node:zlib";

import { EXPORTS } from "../backfill/export.js";
import type { IBackupStore } from "../storage/r2.js";

import { backupDates, PREFIX } from "./backup.js";

/** Puts a copy where load-history looks for it, the newest unless a day is named. */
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

  await mkdir(join(dir, "history"), { recursive: true });

  for (const { file } of [EXPORTS.history, EXPORTS.days]) {
    const packed = join(dir, "history", `${file}.gz`);

    await store.getFile(`${PREFIX}${chosen}/${file}.gz`, packed);
    await pipeline(
      createReadStream(packed),
      createGunzip(),
      createWriteStream(join(dir, "history", file)),
    );
    await rm(packed);
  }

  return chosen;
}
