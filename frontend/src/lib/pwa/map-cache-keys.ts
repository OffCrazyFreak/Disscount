import type { SerwistPlugin } from "serwist";

const MAP_ORIGIN = "https://tiles.openfreemap.org";

// Owner decision 2026-12-07: viewed squares only, 500 at most, 14 days, kept through sign-out.
export const MAP_TILES_CACHE = "map-tiles-v2";
export const MAP_STYLE_CACHE = "map-style";
export const MAP_ASSETS_CACHE = "map-assets";

export const MAP_CACHE_NAMES = [
  MAP_TILES_CACHE,
  MAP_STYLE_CACHE,
  MAP_ASSETS_CACHE,
];

// "map-tiles" held whole tiles; nothing reads it after the move to "map-tiles-v2".
const RETIRED_MAP_CACHES = ["map-tiles"];

export async function deleteRetiredMapCaches(): Promise<void> {
  await Promise.all(RETIRED_MAP_CACHES.map((name) => caches.delete(name)));
}

// The planet build in the path changes weekly, so a versioned key would orphan every saved tile.
const VERSIONED_TILE = /^\/planet\/[^/]+\/(\d+\/\d+\/\d+\.pbf)$/;

export function tileCacheKey(url: URL): string | undefined {
  const tile = VERSIONED_TILE.exec(url.pathname)?.[1];

  return tile && `${MAP_ORIGIN}/planet/${tile}`;
}

export function isMapRequest(url: URL, request: Request): boolean {
  return url.origin === MAP_ORIGIN && request.method === "GET";
}

export const unversionedTileKey: SerwistPlugin = {
  cacheKeyWillBeUsed: async ({ request }) =>
    tileCacheKey(new URL(request.url)) ?? request,
};

// A bad edge copy once answered 200 with an empty tile; cache-first would keep the blank square.
export const skipEmptyBody: SerwistPlugin = {
  cacheWillUpdate: async ({ response }) =>
    (await response.clone().arrayBuffer()).byteLength > 0 ? response : null,
};
