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
    once: () => {},
    off: () => {},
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
  it("adds nothing once the map is gone, as when the page closes mid-draw", async () => {
    const added: string[] = [];
    let onRemove = () => {};
    let removed = false;

    const drawing = registerChainIcons(
      {
        hasImage: (image: string) => {
          // MapLibre clears its style on remove, so a late lookup throws.
          if (removed) throw new TypeError("reading 'getImage'");
          return added.includes(image);
        },
        addImage: (image: string) => added.push(image),
        once: (_event: string, listener: () => void) => {
          onRemove = listener;
        },
        off: () => {},
      } as unknown as MapLibreMap,
      ["konzum"],
    );

    removed = true;
    onRemove();

    await expect(drawing).resolves.toBeUndefined();
    expect(added).not.toContain("chain-konzum");
  });
});
