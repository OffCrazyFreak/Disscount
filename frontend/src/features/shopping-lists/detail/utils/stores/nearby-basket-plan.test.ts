import { describe, expect, it } from "vitest";

import {
  basketDifference,
  planFromPhone,
} from "@/features/shopping-lists/detail/utils/stores/nearby-basket-plan";
import type { DirectoryStoreDto } from "@/lib/api/schemas";
import type { INearbyProduct } from "@/lib/offline/prices/lookup/find-nearby";

const HERE = { lat: 45.8, lon: 15.97 };

function store(chain: string, code: string, lat: number | null) {
  return {
    chain,
    code,
    type: null,
    address: `${chain} ulica 1`,
    city: "Zagreb",
    zipcode: "10000",
    phone: null,
    lat,
    lon: lat === null ? null : HERE.lon,
    locationSource: null,
  } as DirectoryStoreDto;
}

function product(
  askedKey: string,
  prices: [chain: string, store: string, cents: number, special?: number][],
): INearbyProduct {
  return {
    askedKey,
    product: {
      id: Number(askedKey),
      key: askedKey,
      name: askedKey,
      brand: null,
      amount: null,
      unit: null,
    },
    prices: prices.map(([chain, code, priceCents, special]) => ({
      productId: Number(askedKey),
      chain,
      store: code,
      date: "2026-12-24",
      priceCents,
      specialCents: special ?? null,
    })),
  };
}

const MILK = "12345678";
const BREAD = "23456789";

function plan(
  items: { key: string; amount: number }[],
  found: INearbyProduct[],
  stores: DirectoryStoreDto[],
) {
  return planFromPhone(
    { items, chains: null, ...HERE, radiusKm: 3 },
    found,
    stores,
  );
}

describe("a list planned from the prices on this phone", () => {
  it("ranks the store with most items first, then the cheapest, then the nearest", () => {
    const { stores } = plan(
      [
        { key: MILK, amount: 2 },
        { key: BREAD, amount: 1 },
      ],
      [
        product(MILK, [
          ["a", "1", 100],
          ["b", "1", 120, 90],
          ["c", "1", 50],
          ["d", "1", 100],
        ]),
        product(BREAD, [
          ["a", "1", 150],
          ["b", "1", 150],
          ["d", "1", 150],
        ]),
      ],
      [
        store("a", "1", 45.815),
        store("b", "1", 45.81),
        store("c", "1", 45.8),
        store("d", "1", 45.805),
      ],
    );

    expect(stores.map(({ chain }) => chain)).toEqual(["b", "d", "a", "c"]);
    expect(stores[0].total.amountCents).toBe(2 * 90 + 150);
    expect(stores[3].missingKeys).toEqual([BREAD]);
  });

  it("compares the same product quantities even with different missing items at another store", () => {
    const { stores } = plan(
      [
        { key: MILK, amount: 2 },
        { key: BREAD, amount: 1 },
      ],
      [
        product(MILK, [
          ["a", "1", 100],
          ["b", "1", 150],
        ]),
        product(BREAD, [["c", "1", 400]]),
      ],
      ["a", "b", "c"].map((chain) => store(chain, "1", HERE.lat)),
    );
    expect(basketDifference(stores[0], stores[1])).toBe(100);
    expect(basketDifference(stores[0], stores[2])).toBeNull();
  });

  it("ranks only the nearest 300 eligible shops, as online", () => {
    const directory = Array.from({ length: 301 }, (_, i) =>
      store("a", String(i), HERE.lat + i / 100000),
    );
    const { stores } = plan(
      [{ key: MILK, amount: 1 }],
      [
        product(
          MILK,
          directory.map(({ code }) => ["a", code, code === "300" ? 1 : 100]),
        ),
      ],
      directory.reverse(),
    );
    expect(stores[0].total.amountCents).toBe(100);
  });

  it("leaves out stores beyond the distance and those without a place on the map", () => {
    const { stores } = plan(
      [{ key: MILK, amount: 1 }],
      [
        product(MILK, [
          ["a", "1", 100],
          ["b", "1", 100],
          ["c", "1", 100],
        ]),
      ],
      [store("a", "1", 45.81), store("b", "1", 45.9), store("c", "1", null)],
    );

    expect(stores.map(({ chain }) => chain)).toEqual(["a"]);
  });

  it("adds repeated items up and rounds as a receipt does", () => {
    const { itemCount, stores } = plan(
      [
        { key: `0${MILK}`, amount: 0.2 },
        { key: MILK, amount: 0.09 },
      ],
      [product(MILK, [["a", "1", 50]])],
      [store("a", "1", 45.8)],
    );

    expect(itemCount).toBe(1);
    expect(stores[0].total.amountCents).toBe(15);
  });
});
