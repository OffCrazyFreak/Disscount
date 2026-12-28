import { afterEach, describe, expect, it, vi } from "vitest";

import { PLACE_STILL_SCRIPT } from "@/features/map/utils/view/still/place-still-script";
import { stillTilesAround } from "@/features/map/utils/view/still/still-tiles";

/** Runs the script the way the page does: in place, with the answer's timings and address already known. */
function runScript(description: string | null, hash = "") {
  document.body.innerHTML = `<div id="still"><div id="squares"></div><script></script></div>`;
  const script = document.querySelector("script");

  vi.spyOn(document, "currentScript", "get").mockReturnValue(script);
  vi.stubGlobal("location", { hash });
  vi.stubGlobal("innerWidth", 1440);
  vi.stubGlobal("innerHeight", 900);
  vi.spyOn(performance, "getEntriesByType").mockReturnValue([
    {
      serverTiming:
        description === null ? [] : [{ name: "place", description }],
    } as unknown as PerformanceEntry,
  ]);

  new Function(PLACE_STILL_SCRIPT)();

  const still = document.getElementById("still");

  return {
    isPlaced: still?.hasAttribute("data-placed"),
    isHidden: still?.hidden,
    squares: [...document.querySelectorAll("img")].map((image) => ({
      url: image.getAttribute("src"),
      left: Number.parseInt(image.style.left),
      top: Number.parseInt(image.style.top),
      size: Number.parseInt(image.style.width),
    })),
  };
}

describe("the still picture's script", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("draws exactly the squares React draws, as far as the screen reaches", () => {
    const { squares, isPlaced } = runScript("45.81234 15.97771");

    const drawnByReact = stillTilesAround({ lat: 45.81, lon: 15.98, zoom: 11 })
      .filter(
        ({ left, top, size }) =>
          left < 720 && left + size > -720 && top < 450 && top + size > -450,
      )
      .map(({ url, left, top, size }) => ({ url, left, top, size }));

    expect(isPlaced).toBe(true);
    expect(squares.length).toBeGreaterThan(0);
    expect(squares).toEqual(drawnByReact);
  });

  it("leaves the picture of Croatia for an unknown, broken or foreign place", () => {
    for (const place of [null, "", "abc", "48.2 16.37"]) {
      const { squares, isPlaced, isHidden } = runScript(place);

      expect(squares).toEqual([]);
      expect(isPlaced).toBe(false);
      expect(isHidden).toBe(false);
    }
  });

  it("hides the picture when the address opens the map elsewhere", () => {
    const { squares, isHidden } = runScript("45.81 15.98", "#map=12/43.5/16.4");

    expect(isHidden).toBe(true);
    expect(squares).toEqual([]);
  });
});
