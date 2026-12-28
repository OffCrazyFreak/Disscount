import { readdir, stat } from "node:fs/promises";
import { join, relative } from "node:path";

import { log } from "../log.js";
import type { IBackupStore } from "../storage/r2.js";
import { readUploadBudget } from "../storage/upload-budget.js";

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

export async function dayFiles(root: string, before: string) {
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

// The run lock keeps the bucket listing valid through the last upload.
export async function uploadBackfill(
  store: IBackupStore,
  files: Awaited<ReturnType<typeof dayFiles>>,
  confirmed: Set<string>,
  record: (confirmation: string) => Promise<void>,
  signal?: AbortSignal,
) {
  // A weekly backup restores just the CSVs and needs no bucket writes.
  if (!files.length) return { files: 0, bytes: 0 };
  const existing = await store.listFiles("");
  const objects = new Map(existing.map((object) => [object.key, object]));
  const pending = files.filter(({ key, size }) => {
    const object = objects.get(key);
    return (
      !object?.etag ||
      object.size !== size ||
      !confirmed.has(JSON.stringify([key, object.etag]))
    );
  });
  if (!pending.length) return { files: 0, bytes: 0 };
  const check = await readUploadBudget({ listFiles: async () => existing });
  await check(pending);

  let bytes = 0;
  for (const [index, file] of pending.entries()) {
    signal?.throwIfAborted();
    const etag = await store.putFile(
      file.key,
      file.path,
      "application/vnd.apache.parquet",
      signal,
    );
    if (etag) await record(JSON.stringify([file.key, etag]));
    bytes += file.size;
    if (index % 100 === 99) {
      log.info("history files uploaded", {
        done: index + 1,
        of: pending.length,
      });
    }
  }

  return { files: pending.length, bytes };
}
