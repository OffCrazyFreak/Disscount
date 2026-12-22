import type { Map as MapLibreMap } from "maplibre-gl";
import { describe, expect, it, vi } from "vitest";

import { registerMissingChainIcons } from "./register-chain-icons";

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
