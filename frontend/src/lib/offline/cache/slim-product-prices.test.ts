import { describe, expect, it } from "vitest";

import { slimSavedProductPrices } from "@/lib/offline/cache/slim-product-prices";

function row(chain: string, code: string, city: string, price: number) {
  return {
    chain,
    ean: "1",
    price_date: "2026-12-07",
    regular_price: price,
    special_price: null,
    unit_price: null,
    best_price_30: null,
    anchor_price: null,
    store: { code, city, address: null, zipcode: null, lat: null, lon: null },
  };
}

function savedQuery(queryKey: unknown[], data: unknown) {
  return {
    queryKey,
    queryHash: JSON.stringify(queryKey),
    state: { data, status: "success" },
  } as unknown as Parameters<typeof slimSavedProductPrices>[0][number];
}

const prices = savedQuery(["cijene", "prices", "product", { eans: "1" }], {
  store_prices: [
    row("konzum", "1", "Zagreb", 2),
    row("konzum", "2", "Split", 1),
    row("konzum", "3", "Osijek", 3),
    row("lidl", "4", "Rijeka", 1.5),
    row("lidl", "5", "Zagreb", 1.8),
  ],
});

function savedCodes(queries: ReturnType<typeof slimSavedProductPrices>) {
  const data = queries.find((query) => query.queryKey[1] === "prices")?.state
    .data as { store_prices: { store: { code: string } }[] };

  return data.store_prices.map((price) => price.store.code);
}

describe("slimSavedProductPrices", () => {
  it("keeps the pinned towns' stores and each chain's cheapest store", () => {
    const profile = savedQuery(["users", "me"], {
      pinnedPlaces: [{ placeName: "Zagreb" }],
    });

    expect(savedCodes(slimSavedProductPrices([profile, prices]))).toEqual([
      "1",
      "2",
      "4",
      "5",
    ]);
  });

  it("marks the partial copy stale, so the next online visit refetches every store", () => {
    const [saved] = slimSavedProductPrices([prices]);

    expect(saved.state.isInvalidated).toBe(true);
  });

  it("keeps a chain whose prices are all unreadable, by its first store", () => {
    const unreadable = savedQuery(
      ["cijene", "prices", "product", { eans: "2" }],
      {
        store_prices: [
          { ...row("spar", "6", "Pula", 1), regular_price: null },
          { ...row("spar", "7", "Pula", 1), regular_price: null },
        ],
      },
    );

    expect(savedCodes(slimSavedProductPrices([unreadable]))).toEqual(["6"]);
  });

  it("keeps each chain's cheapest store for a visitor with no pinned towns", () => {
    expect(savedCodes(slimSavedProductPrices([prices]))).toEqual(["2", "4"]);
  });

  it("leaves every other saved query as it was", () => {
    const lists = savedQuery(["shoppingLists", "me"], [{ id: "a" }]);

    expect(slimSavedProductPrices([lists])).toEqual([lists]);
  });
});
