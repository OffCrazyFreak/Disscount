import type { Map as MapLibreMap } from "maplibre-gl";
import { describe, expect, it, vi } from "vitest";

import {
  registerChainIcons,
  registerMissingChainIcons,
} from "./register-chain-icons";

vi.mock("./chain-icon", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./chain-icon")>()),
  renderChainIcon: vi.fn(async () => ({})),
  renderSelectedFrame: vi.fn(() => ({})),
}));

async function resolve(id: string) {
  const added: string[] = [];
  let resolver: (id: string) => void | Promise<void> = () => {};

  registerMissingChainIcons({
    hasImage: (image: string) => added.includes(image),
    addImage: (image: string) => added.push(image),
    setMissingStyleImageResolver: (next: typeof resolver) => {
      resolver = next;
    },
    style: {},
  } as unknown as MapLibreMap);

  await resolver(id);

  return added;
}

describe("registerMissingChainIcons", () => {
  it("draws an icon for a chain nobody listed", async () => {
    expect(await resolve("chain-newshop")).toContain("chain-newshop");
  });

  it("leaves other missing images alone", async () => {
    expect(await resolve("chain-")).toEqual([]);
    expect(await resolve("road-shield")).toEqual([]);
  });
});

describe("registerChainIcons", () => {
  it.each([
    ["the map is removed", undefined],
    ["the graphics context is lost", null],
  ])("adds nothing once %s mid-draw", async (_case, lostStyle) => {
    const added: string[] = [];
    const map = {
      style: {} as object | null | undefined,
      // MapLibre reads the style here, so a late lookup without one throws.
      hasImage(image: string) {
        if (!map.style) throw new TypeError("reading 'getImage'");
        return added.includes(image);
      },
      addImage: (image: string) => added.push(image),
    };

    const drawing = registerChainIcons(map as unknown as MapLibreMap, [
      "konzum",
    ]);
    map.style = lostStyle;

    await expect(drawing).resolves.toBeUndefined();
    expect(added).not.toContain("chain-konzum");
  });
});
