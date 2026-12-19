import { readFile, stat } from "node:fs/promises";

import type { IObjectStore } from "../src/storage/r2.js";

export function createMemoryStore(): IObjectStore & {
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
    },
    async totalBytes() {
      return [...sizes.values()].reduce((sum, size) => sum + size, 0);
    },
  };
}
