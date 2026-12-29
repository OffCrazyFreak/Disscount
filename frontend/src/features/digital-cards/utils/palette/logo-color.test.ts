import { describe, expect, it } from "vitest";

import { logoPaletteColor } from "./logo-color";

function pixels(...colours: [number, number, number, number, number][]) {
  return Uint8Array.from(
    colours.flatMap(([r, g, b, a, count]) =>
      Array.from({ length: count }, () => [r, g, b, a]).flat(),
    ),
  );
}

describe("logoPaletteColor", () => {
  it("ignores white background and black text", () => {
    const logo = pixels(
      [255, 255, 255, 255, 60],
      [0, 0, 0, 255, 30],
      [213, 0, 0, 255, 10],
    );

    expect(logoPaletteColor(logo)).toBe("tomato");
  });

  it("ignores see-through pixels", () => {
    const logo = pixels([63, 81, 181, 0, 90], [11, 128, 67, 255, 10]);

    expect(logoPaletteColor(logo)).toBe("basil");
  });

  it("falls back to graphite for a blank logo", () => {
    expect(logoPaletteColor(pixels([0, 0, 0, 0, 10]))).toBe("graphite");
  });

  it("falls back to graphite for a black wordmark", () => {
    const logo = pixels([255, 255, 255, 255, 99], [213, 0, 0, 255, 1]);

    expect(logoPaletteColor(logo)).toBe("graphite");
  });
});
