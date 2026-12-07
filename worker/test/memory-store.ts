import { stat } from "node:fs/promises";

import type { IObjectStore } from "../src/storage/r2.js";

export function createMemoryStore(): IObjectStore & {
  sizes: Map<string, number>;
} {
  const sizes = new Map<string, number>();

  return {
    sizes,
    async putFile(key, path) {
      sizes.set(key, (await stat(path)).size);
    },
    async totalBytes() {
      return [...sizes.values()].reduce((sum, size) => sum + size, 0);
    },
  };
}
