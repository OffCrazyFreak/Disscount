import type { IObjectStore } from "../src/storage/r2.js";

export function createMemoryStore(): IObjectStore & {
  objects: Map<string, unknown>;
} {
  const objects = new Map<string, unknown>();

  return {
    objects,
    async putJson(key, value) {
      objects.set(key, JSON.parse(JSON.stringify(value)));
    },
    async getJson(key) {
      return (objects.get(key) ?? null) as never;
    },
    async listKeys(prefix) {
      return [...objects.keys()].filter((key) => key.startsWith(prefix));
    },
    async totalBytes() {
      return [...objects.values()].reduce<number>(
        (sum, value) => sum + JSON.stringify(value).length,
        0,
      );
    },
  };
}
