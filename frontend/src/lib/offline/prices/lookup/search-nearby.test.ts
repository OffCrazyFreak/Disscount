import { readFileSync } from "node:fs";

import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  type ISearchFilter,
  searchNearby,
} from "@/lib/offline/prices/lookup/search-nearby";

const phone = vi.hoisted(() => ({ read: vi.fn() }));

vi.mock("@/lib/offline/prices/files/price-files-store", () => ({
  readHeld: async () => ({
    day: "2026-12-10",
    names: ["names"],
    prices: ["prices"],
  }),
  readPriceFile: phone.read,
}));
vi.mock("@/lib/offline/prices/lookup/is-too-old", () => ({
  isTooOld: () => false,
}));

const example = JSON.parse(
  readFileSync(
    new URL("../../../../../../contracts/offline-prices.json", import.meta.url),
    "utf8",
  ),
) as { file: string };

// Ids are steps from the line before: 7, 130 and 99999.
const NAMES = [
  "7\t3850007\tMlijeko Dukat",
  "123\t3850130\tMlijeko",
  "99869\t3859999\tMlijeko trajno",
].join("\n");

const plain: ISearchFilter = {
  brands: [],
  chains: null,
  stores: null,
  sort: "best",
};

async function found(filter: Partial<ISearchFilter>) {
  const products = await searchNearby(["mlijeko"], { ...plain, ...filter });

  return products.map(({ product }) => product.key);
}

describe("a search over the files on the phone", () => {
  beforeEach(() => {
    phone.read.mockImplementation(async (name: string) =>
      name === "names"
        ? new TextEncoder().encode(NAMES)
        : Uint8Array.from(Buffer.from(example.file, "base64")),
    );
  });

  it("orders by the cheapest price or the name when asked", async () => {
    expect(await found({ sort: "price_asc" })).toEqual([
      "3850130",
      "3859999",
      "3850007",
    ]);
    expect(await found({ sort: "name" })).toEqual([
      "3850130",
      "3850007",
      "3859999",
    ]);
  });

  it("keeps only what a store in the picked places sells", async () => {
    expect(await found({ stores: ["spar A8"] })).toEqual(["3850007"]);
  });

  it("fails rather than finding nothing when the files cannot be read", async () => {
    phone.read.mockResolvedValue(null);

    await expect(found({})).rejects.toThrow("could not be read");
  });
});
