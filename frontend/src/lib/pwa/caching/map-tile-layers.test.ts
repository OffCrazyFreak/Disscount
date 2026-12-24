import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  dropUnstyledLayers,
  forgetStyledLayers,
} from "@/lib/pwa/caching/map-tile-layers";
import { layer, tile } from "@/test/fixtures/vector-tile";

const STYLE_URL = "https://tiles.openfreemap.org/styles/positron";
const TILE_URL = "https://tiles.openfreemap.org/planet/14/8919/5841.pbf";

const FULL_TILE = tile(layer("water"), layer("poi", 300), layer("place"));

let savedStyles: Map<string, string>;
let deletedCaches: string[];

function styleWith(...sourceLayers: string[]): string {
  return JSON.stringify({
    layers: [
      { id: "background", type: "background" },
      ...sourceLayers.map((name) => ({
        id: name,
        source: "openmaptiles",
        "source-layer": name,
      })),
    ],
  });
}

function tileResponse(body: Uint8Array<ArrayBuffer>): Response {
  return new Response(body, {
    headers: {
      "content-type": "application/vnd.mapbox-vector-tile",
      "content-encoding": "gzip",
      "content-length": "123",
    },
  });
}

async function saved(response: Response): Promise<Response | null | undefined> {
  return dropUnstyledLayers.cacheWillUpdate?.({
    response,
    request: new Request(TILE_URL),
    event: new Event("fetch") as ExtendableEvent,
    state: {},
  });
}

async function bodyOf(response: Response | null | undefined) {
  return new Uint8Array(await response!.arrayBuffer());
}

beforeEach(() => {
  savedStyles = new Map();
  deletedCaches = [];
  vi.stubGlobal("caches", {
    delete: async (name: string) => {
      deletedCaches.push(name);
      return true;
    },
    open: async () => ({
      keys: async () => [...savedStyles.keys()].map((url) => new Request(url)),
      match: async (request: Request) => {
        const style = savedStyles.get(request.url);
        return style === undefined ? undefined : new Response(style);
      },
    }),
  });
});

function styleSaved(oldStyle: string | undefined, newStyle: string) {
  return forgetStyledLayers.cacheDidUpdate?.({
    cacheName: "map-style",
    request: new Request(STYLE_URL),
    oldResponse: oldStyle === undefined ? undefined : new Response(oldStyle),
    newResponse: new Response(newStyle),
    event: new Event("fetch") as ExtendableEvent,
    state: {},
  });
}

afterEach(async () => {
  await styleSaved(undefined, styleWith());
});

describe("dropUnstyledLayers", () => {
  it("saves only the layers the saved style draws, with headers that fit the new body", async () => {
    savedStyles.set(STYLE_URL, styleWith("water", "place"));

    const response = await saved(tileResponse(FULL_TILE));

    expect(await bodyOf(response)).toEqual(
      tile(layer("water"), layer("place")),
    );
    expect(response?.status).toBe(200);
    expect(response?.headers.get("content-type")).toBe(
      "application/vnd.mapbox-vector-tile",
    );
    expect(response?.headers.has("content-encoding")).toBe(false);
    expect(response?.headers.has("content-length")).toBe(false);
  });

  it("saves the whole tile while no style is saved, then strips once one is", async () => {
    const original = tileResponse(FULL_TILE);

    expect(await saved(original)).toBe(original);

    savedStyles.set(STYLE_URL, styleWith("water"));

    expect(await bodyOf(await saved(tileResponse(FULL_TILE)))).toEqual(
      tile(layer("water")),
    );
  });

  it("saves a body it cannot read as a tile unchanged", async () => {
    savedStyles.set(STYLE_URL, styleWith("water"));
    const original = tileResponse(Uint8Array.from([0x1f, 0x8b, 0x08]));

    expect(await saved(original)).toBe(original);
  });

  it("ignores saved entries that are not styles", async () => {
    savedStyles.set(STYLE_URL, styleWith("water"));
    savedStyles.set("https://tiles.openfreemap.org/planet", "not json");

    expect(await bodyOf(await saved(tileResponse(FULL_TILE)))).toEqual(
      tile(layer("water")),
    );
  });

  it("reads the layer list again after a new style is saved", async () => {
    savedStyles.set(STYLE_URL, styleWith("water"));
    await saved(tileResponse(FULL_TILE));

    savedStyles.set(STYLE_URL, styleWith("water", "poi", "place"));
    await styleSaved(styleWith("water"), styleWith("water", "poi", "place"));
    const original = tileResponse(FULL_TILE);

    expect(await saved(original)).toBe(original);
  });

  it("clears the saved tiles once the style draws a layer the old one did not", async () => {
    await styleSaved(styleWith("water"), styleWith("water", "poi"));

    expect(deletedCaches).toEqual(["map-tiles-v2"]);
  });

  it("keeps the saved tiles when a new style draws no new layer", async () => {
    await styleSaved(styleWith("water", "place"), styleWith("water"));

    expect(deletedCaches).toEqual([]);
  });

  it("keeps the saved tiles on the first style save, with nothing to compare", async () => {
    await styleSaved(undefined, styleWith("water", "poi"));

    expect(deletedCaches).toEqual([]);
  });
});
