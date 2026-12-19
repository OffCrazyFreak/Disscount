import { readdir, stat } from "node:fs/promises";
import { join, relative } from "node:path";

import { log } from "../log.js";
import { STORAGE_LIMIT_BYTES, type IObjectStore } from "../storage/r2.js";

const PREFIXES = ["changes/v1", "rejects/v1"];

// A backfill with no rejected rows has no rejects folder; any other read error stops the upload.
async function daysIn(dir: string) {
  try {
    return await readdir(dir);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

async function dayFiles(root: string, before: string) {
  const files: { key: string; path: string; size: number }[] = [];

  for (const prefix of PREFIXES) {
    for (const day of await daysIn(join(root, prefix))) {
      if (day >= before) continue;

      for (const name of await readdir(join(root, prefix, day))) {
        const path = join(root, prefix, day, name);

        files.push({
          key: relative(root, path),
          path,
          size: (await stat(path)).size,
        });
      }
    }
  }

  return files;
}

// The per-store day files of days before the live import's first one, under the keys it uses; R2 has no spending
// cap, so nothing goes up past the worker's 8 GB stop. A repeat overwrites the same keys.
export async function uploadBackfill(
  store: IObjectStore,
  root: string,
  before: string,
) {
  const files = await dayFiles(root, before);
  const adding = files.reduce((sum, file) => sum + file.size, 0);
  const used = await store.totalBytes();

  if (used + adding >= STORAGE_LIMIT_BYTES) {
    throw new Error(
      `the bucket holds ${used} bytes; ${adding} more would pass its ${STORAGE_LIMIT_BYTES} byte limit`,
    );
  }

  for (const [index, file] of files.entries()) {
    await store.putFile(file.key, file.path, "application/vnd.apache.parquet");

    if (index % 100 === 99) {
      log.info("history files uploaded", { done: index + 1, of: files.length });
    }
  }

  return { files: files.length, bytes: adding };
}
