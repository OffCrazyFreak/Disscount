import { readFileSync } from "node:fs";

import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  type ISearchFilter,
  searchNearby,
} from "@/lib/offline/prices/lookup/search-nearby";

const phone = vi.hoisted(() => ({ read: vi.fn(), name: "names", expired: "" }));

vi.mock("@/lib/offline/prices/files/price-files-store", () => ({
  readHeld: async () => ({
    day: "2026-12-10",
    names: [phone.name],
    prices: ["prices"],
  }),
  readPriceFile: phone.read,
}));
vi.mock("@/lib/offline/prices/lookup/is-too-old", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./is-too-old")>()),
  isTooOld: ({ day }: { day: string }) => day === phone.expired,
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
    phone.name = "names";
    phone.expired = "";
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

  it("compares litres separately from pieces before comparing prices", async () => {
    phone.name = "sizes";
    phone.read.mockResolvedValueOnce(
      new TextEncoder().encode(
        [
          "7\t3850007\tMlijeko Dukat\t\t1\tl",
          "123\t3850130\tMlijeko\t\t1\tkom",
          "99869\t3859999\tMlijeko trajno\t\t0.1\tl",
        ].join("\n"),
      ),
    );
    expect(await found({ sort: "unit_price" })).toEqual([
      "3850007",
      "3859999",
      "3850130",
    ]);
  });

  it("keeps a cheaper inflected match and known sizes ahead of an exact word", async () => {
    phone.name = "inflected";
    phone.read.mockResolvedValueOnce(
      new TextEncoder().encode(
        [
          "7\t3850007\tMlijeko Dukat\t\t1\tl",
          "123\t3850130\tMlijeko",
          "99869\t3859999\tMlijeka trajna\t\t2\tl",
        ].join("\n"),
      ),
    );
    expect(await found({ sort: "unit_price" })).toEqual([
      "3859999",
      "3850007",
      "3850130",
    ]);
  });

  it("repeats the ranking when a chain expires between the two file reads", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-12-27T23:59:59Z"));
      let reads = 0;
      phone.read.mockImplementation(async (name: string) => {
        if (name === "names") return new TextEncoder().encode(NAMES);
        if (++reads === 2) {
          vi.setSystemTime(new Date("2026-12-28T00:00:00Z"));
          phone.expired = "2026-12-23";
        }
        return Uint8Array.from(Buffer.from(example.file, "base64"));
      });
      expect(await found({ sort: "price_asc" })).toEqual([
        "3859999",
        "3850007",
        "3850130",
      ]);
      expect(reads).toBe(4);
    } finally {
      vi.useRealTimers();
    }
  });

  it("excludes expired chains before ordering current offers", async () => {
    phone.expired = "2026-12-23";
    expect(await found({ sort: "price_asc" })).toEqual([
      "3859999",
      "3850007",
      "3850130",
    ]);
    expect(await found({ stores: ["spar A8"] })).toEqual([]);
  });

  it("includes the cheapest match even after 500 closer names", async () => {
    phone.name = "many";
    const lines = Array.from(
      { length: 501 },
      (_, i) => `1\t${1500 - i}\tMlijeko${i === 500 ? " zadnje" : ""}`,
    );
    const header = new TextEncoder().encode(
      JSON.stringify({
        form: 1,
        chains: [{ code: "spar", date: "2026-12-24", stores: ["A"] }],
      }),
    );
    // One store, 501 consecutive IDs, no discounts or store-specific exceptions.
    const file = Uint8Array.from([
      header.length,
      ...header,
      245,
      3,
      ...Array(501).fill(1),
      ...Array(500).fill(100),
      1,
      ...Array(500).fill(0),
      203,
      1, // The last product's special exceeds the regular price.
      ...Array(501).fill(128),
      ...Array(501).fill(0),
      0,
    ]);
    phone.read.mockImplementation(async (name: string) =>
      name === "many" ? new TextEncoder().encode(lines.join("\n")) : file,
    );
    const matches = await found({ sort: "price_asc" });
    expect(matches).toHaveLength(100);
    expect(matches[0]).toBe("1000");
    const tied = await found({ sort: "unit_price" });
    expect(tied.slice(0, 3)).toEqual(["1000", "1001", "1002"]);
  });

  it("keeps only what a store in the picked places sells", async () => {
    expect(await found({ stores: ["spar A8"] })).toEqual(["3850007"]);
  });

  it("fails rather than finding nothing when the files cannot be read", async () => {
    phone.read.mockResolvedValue(null);

    await expect(found({})).rejects.toThrow("could not be read");
  });
});
