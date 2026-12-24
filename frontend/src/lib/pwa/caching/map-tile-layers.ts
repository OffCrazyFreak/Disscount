import type { SerwistPlugin } from "serwist";

import {
  MAP_STYLE_CACHE,
  MAP_TILES_CACHE,
} from "@/lib/pwa/caching/map-cache-keys";
import { keepTileLayers } from "@/lib/pwa/caching/vector-tile-layers";

interface IStyleLayer {
  "source-layer"?: unknown;
}

let styledLayers: Promise<ReadonlySet<string> | undefined> | undefined;

async function sourceLayersOf(style: Response): Promise<string[]> {
  const { layers } = (await style.json()) as { layers?: IStyleLayer[] };

  return (layers ?? [])
    .map((layer) => layer["source-layer"])
    .filter((name): name is string => typeof name === "string");
}

// Read from the saved style rather than listed here, so a layer OpenFreeMap starts drawing is never stripped.
async function readStyledLayers(): Promise<ReadonlySet<string> | undefined> {
  try {
    const cache = await caches.open(MAP_STYLE_CACHE);
    const names = new Set<string>();

    for (const request of await cache.keys()) {
      if (!new URL(request.url).pathname.startsWith("/styles/")) continue;

      const style = await cache.match(request);
      if (!style) continue;

      for (const name of await sourceLayersOf(style)) names.add(name);
    }

    return names.size > 0 ? names : undefined;
  } catch {
    return undefined;
  }
}

function strippedResponse(
  response: Response,
  body: Uint8Array<ArrayBuffer>,
): Response {
  const headers = new Headers(response.headers);

  // The browser already decoded the body, and the new one is shorter.
  headers.delete("content-encoding");
  headers.delete("content-length");

  return new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/** Saves tiles without the layers the map style never draws; anything it cannot read is saved whole. */
export const dropUnstyledLayers: SerwistPlugin = {
  cacheWillUpdate: async ({ response }) => {
    styledLayers ??= readStyledLayers();
    const keep = await styledLayers;

    if (!keep) {
      // No saved style yet, so the next tile looks again instead of saving every tile whole.
      styledLayers = undefined;
      return response;
    }

    const tile = new Uint8Array(await response.clone().arrayBuffer());
    const stripped = keepTileLayers(tile, keep);

    return stripped && stripped !== tile
      ? strippedResponse(response, stripped)
      : response;
  },
};

async function layersOf(response: Response | null | undefined) {
  if (!response) return [];

  try {
    return await sourceLayersOf(response.clone());
  } catch {
    return [];
  }
}

// Compared with the style it replaces, which the worker reads from the cache, so it holds across restarts.
async function drawsNewLayer(
  oldStyle: Response | null | undefined,
  newStyle: Response,
): Promise<boolean> {
  const before = new Set(await layersOf(oldStyle));
  if (before.size === 0) return false;

  return (await layersOf(newStyle)).some((name) => !before.has(name));
}

/** Goes on the style rule, so the next tile reads the layer list again from the newly saved style. */
export const forgetStyledLayers: SerwistPlugin = {
  cacheDidUpdate: async ({ request, oldResponse, newResponse }) => {
    styledLayers = undefined;
    if (!new URL(request.url).pathname.startsWith("/styles/")) return;

    // Saved tiles lack the layer the style now draws, so they are fetched again instead of drawing without it.
    if (await drawsNewLayer(oldResponse, newResponse)) {
      await caches.delete(MAP_TILES_CACHE);
    }
  },
};
