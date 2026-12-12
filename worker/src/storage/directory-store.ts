import { copyFile, mkdir, stat } from "node:fs/promises";
import { dirname, join } from "node:path";

import type { IObjectStore } from "./r2.js";

// The backfill's files on local disk, under the keys R2 will hold them; the load command uploads them.
export function createDirectoryStore(root: string): IObjectStore {
  let total = 0;

  return {
    async putFile(key, path) {
      const target = join(root, key);

      await mkdir(dirname(target), { recursive: true });
      await copyFile(path, target);
      total += (await stat(target)).size;
    },
    async totalBytes() {
      return total;
    },
  };
}
