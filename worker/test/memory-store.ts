import { readFile, stat, writeFile } from "node:fs/promises";

import type { IBackupStore } from "../src/storage/r2.js";

export function createMemoryStore(): IBackupStore & {
  sizes: Map<string, number>;
  files: Map<string, Buffer>;
} {
  const sizes = new Map<string, number>();
  const files = new Map<string, Buffer>();

  return {
    sizes,
    files,
    async putFile(key, path) {
      sizes.set(key, (await stat(path)).size);
      files.set(key, await readFile(path));
      return files.get(key)!.toString("base64");
    },
    async listFiles(prefix) {
      return [...sizes]
        .filter(([key]) => key.startsWith(prefix))
        .map(([key, size]) => ({
          key,
          size,
          etag: files.get(key)?.toString("base64"),
        }));
    },
    async getFile(key, path) {
      await writeFile(path, files.get(key)!);
    },
    async remove(key) {
      sizes.delete(key);
      files.delete(key);
    },
    async totalBytes() {
      return [...sizes.values()].reduce((sum, size) => sum + size, 0);
    },
  };
}
