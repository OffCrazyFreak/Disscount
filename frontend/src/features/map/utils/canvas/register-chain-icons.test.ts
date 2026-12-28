import type { Map as MapLibreMap } from "maplibre-gl";
import { describe, expect, it, vi } from "vitest";

import { loadChainIcon } from "./chain-icon";
import {
  registerChainIcons,
  registerMissingChainIcons,
} from "./register-chain-icons";

vi.mock("./chain-icon", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./chain-icon")>()),
  renderChainIcon: vi.fn(() => ({})),
  loadChainIcon: vi.fn(async () => undefined),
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
  it("makes both pins available even when only one logo arrives", async () => {
    const image = {} as ImageData;
    vi.mocked(loadChainIcon)
      .mockImplementationOnce(() => new Promise(() => {}))
      .mockResolvedValueOnce(image);
    const map = {
      style: {},
      hasImage: (id: string) =>
        map.addImage.mock.calls.some(([key]) => key === id),
      addImage: vi.fn(),
      updateImage: vi.fn(),
      triggerRepaint: vi.fn(),
    };

    registerChainIcons(map as unknown as MapLibreMap, ["konzum", "dm"]);
    expect(map.hasImage("chain-konzum")).toBe(true);
    expect(map.hasImage("chain-dm")).toBe(true);
    await Promise.resolve();
    expect(map.triggerRepaint).toHaveBeenCalledOnce();
    expect(map.updateImage).toHaveBeenCalledExactlyOnceWith("chain-dm", image);
  });

  it.each([
    ["the map is removed", undefined],
    ["the graphics context is lost", null],
    ["the style changes", {}],
  ])("ignores a late logo once %s mid-draw", async (_case, lostStyle) => {
    const added: string[] = [];
    const map = {
      updateImage: vi.fn(),
      triggerRepaint: vi.fn(),
      style: {} as object | null | undefined,
      // MapLibre reads the style here, so a late lookup without one throws.
      hasImage(image: string) {
        if (!map.style) throw new TypeError("reading 'getImage'");
        return added.includes(image);
      },
      addImage: (image: string) => added.push(image),
    };

    vi.mocked(loadChainIcon).mockResolvedValueOnce({} as ImageData);
    registerChainIcons(map as unknown as MapLibreMap, ["konzum"]);
    map.style = lostStyle;

    await Promise.resolve();
    expect(added).toContain("chain-konzum");
    expect(map.updateImage).not.toHaveBeenCalled();
    expect(map.triggerRepaint).not.toHaveBeenCalled();
  });
});
