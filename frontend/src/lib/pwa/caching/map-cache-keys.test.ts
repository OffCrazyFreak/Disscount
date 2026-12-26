import { describe, expect, it, vi } from "vitest";

import {
  deleteRetiredMapCaches,
  skipEmptyBody,
  tileCacheKey,
} from "@/lib/pwa/caching/map-cache-keys";

const TILE =
  "https://tiles.openfreemap.org/planet/20261122_124456_pt/14/8919/5841.pbf";

function update(body: string) {
  return skipEmptyBody.cacheWillUpdate?.({
    response: new Response(body),
    request: new Request(TILE),
    event: new Event("fetch") as ExtendableEvent,
    state: {},
  });
}

describe("tileCacheKey", () => {
  it("keys a tile without its planet build, so a weekly build keeps saved squares", () => {
    const thisWeek = tileCacheKey(new URL(TILE));
    const nextWeek = tileCacheKey(
      new URL(TILE.replace("20261122_124456_pt", "20261129_101500_pt")),
    );

    expect(thisWeek).toBe(
      "https://tiles.openfreemap.org/planet/14/8919/5841.pbf",
    );
    expect(nextWeek).toBe(thisWeek);
  });

  it.each([
    "https://tiles.openfreemap.org/planet",
    "https://tiles.openfreemap.org/styles/positron",
    "https://tiles.openfreemap.org/fonts/Noto%20Sans%20Regular/0-255.pbf",
  ])("leaves %s to the other map rules", (url) => {
    expect(tileCacheKey(new URL(url))).toBeUndefined();
  });
});

describe("skipEmptyBody", () => {
  it("keeps an empty tile out of the cache", async () => {
    expect(await update("")).toBeNull();
  });

  it("caches a tile with data", async () => {
    expect(await update("tile")).toBeInstanceOf(Response);
  });
});

describe("deleteRetiredMapCaches", () => {
  it("deletes the cache that held whole tiles and leaves the current one", async () => {
    const deleted: string[] = [];
    vi.stubGlobal("caches", {
      delete: async (name: string) => {
        deleted.push(name);
        return true;
      },
    });

    await deleteRetiredMapCaches();

    expect(deleted).toEqual(["map-tiles"]);
  });
});
