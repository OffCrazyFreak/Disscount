import { describe, expect, it } from "vitest";

import { keepTileLayers } from "@/lib/pwa/caching/vector-tile-layers";
import {
  bytesField,
  fixed32Field,
  layer,
  tile,
  varintField,
} from "@/test/fixtures/vector-tile";

const KEEP = new Set(["water", "transportation"]);

describe("keepTileLayers", () => {
  it("drops the layers the style never draws and keeps the rest byte for byte", () => {
    const full = tile(
      layer("water"),
      layer("poi", 300),
      layer("transportation", 200),
      layer("housenumber"),
    );

    expect(keepTileLayers(full, KEEP)).toEqual(
      tile(layer("water"), layer("transportation", 200)),
    );
  });

  it("hands back the same tile when every layer is kept", () => {
    const full = tile(layer("water"), layer("transportation"));

    expect(keepTileLayers(full, KEEP)).toBe(full);
  });

  it("keeps fields outside the layers and a layer it cannot name", () => {
    const unnamed = bytesField(3, varintField(15, 2));
    const full = tile(
      varintField(7, 300),
      layer("poi"),
      fixed32Field(9, 1),
      unnamed,
    );

    expect(keepTileLayers(full, KEEP)).toEqual(
      tile(varintField(7, 300), fixed32Field(9, 1), unnamed),
    );
  });

  it("reads layer names written in any script", () => {
    const full = tile(layer("vodotoč"), layer("water"));

    expect(keepTileLayers(full, new Set(["vodotoč"]))).toEqual(
      tile(layer("vodotoč")),
    );
  });

  it.each([
    ["gzip bytes", Uint8Array.from([0x1f, 0x8b, 0x08, 0x00, 0x00])],
    ["a cut-off tile", layer("poi", 300).subarray(0, 100)],
    ["an unfinished varint", Uint8Array.from([0x1a, 0xff, 0xff])],
    ["a group field", Uint8Array.from([0x1b])],
  ])("gives up on %s so the tile is saved whole", (_, bytes) => {
    expect(keepTileLayers(bytes, KEEP)).toBeUndefined();
  });
});
