import { stat } from "node:fs/promises";

import { STORAGE_LIMIT_BYTES, type IBackupStore } from "./r2.js";

export class StorageLimitError extends Error {}
export class ArchiveTooLargeError extends StorageLimitError {}

export interface IUploadFile {
  key: string;
  path: string;
}

/** One bucket listing per archive, while the import lock excludes the other writers. */
export async function readUploadBudget(store: Pick<IBackupStore, "listFiles">) {
  const sizes = new Map<string, number>();
  let used = 0;

  const existing = await store.listFiles("").catch((error: unknown) => {
    throw new StorageLimitError(`price storage size unknown: ${String(error)}`);
  });
  for (const { key, size } of existing) {
    sizes.set(key, size);
    used += size;
  }

  if (used >= STORAGE_LIMIT_BYTES) {
    throw new StorageLimitError(
      `price storage holds ${used} bytes, at or over its ${STORAGE_LIMIT_BYTES} byte limit`,
    );
  }

  return async function checkUpload(files: IUploadFile[]) {
    let projected = used;

    // Check every prefix, since a smaller replacement later cannot pay for an earlier upload.
    for (const { key, path } of files) {
      projected += (await stat(path)).size - (sizes.get(key) ?? 0);
      if (projected >= STORAGE_LIMIT_BYTES) {
        throw new ArchiveTooLargeError(
          `price storage holds ${used} bytes, no room for this archive under its ${STORAGE_LIMIT_BYTES} byte limit`,
        );
      }
    }
  };
}
