import { describe, expect, it } from "vitest";

import { stillTilesAround } from "@/features/map/utils/view/still/still-tiles";

const ZAGREB = { lat: 45.81, lon: 15.98 };

describe("stillTilesAround", () => {
  it("covers the largest screen without a gap", () => {
    for (const zoom of [11, 12]) {
      const tiles = stillTilesAround({ ...ZAGREB, zoom });

      expect(Math.min(...tiles.map((tile) => tile.left))).toBeLessThanOrEqual(
        -1280,
      );
      expect(
        Math.max(...tiles.map((tile) => tile.left + tile.size)),
      ).toBeGreaterThanOrEqual(1280);
      expect(Math.min(...tiles.map((tile) => tile.top))).toBeLessThanOrEqual(
        -720,
      );
      expect(
        Math.max(...tiles.map((tile) => tile.top + tile.size)),
      ).toBeGreaterThanOrEqual(720);
    }
  });

  it("puts the square that holds the point under the middle of the map", () => {
    const middle = stillTilesAround({ ...ZAGREB, zoom: 11 }).find(
      (tile) =>
        tile.left <= 0 &&
        tile.left + tile.size > 0 &&
        tile.top <= 0 &&
        tile.top + tile.size > 0,
    );

    expect(middle?.url).toBe("/map-still/v1/1114/730.webp");
  });

  it("asks a phone only for the squares it shows", () => {
    const phone = stillTilesAround({ ...ZAGREB, zoom: 11 }).filter(
      (tile) => tile.screen === "phone" && !tile.onlyTall,
    );

    expect(phone.length).toBeLessThanOrEqual(6);
  });
});
