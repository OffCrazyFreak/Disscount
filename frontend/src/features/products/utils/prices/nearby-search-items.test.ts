import { describe, expect, it } from "vitest";

import { isFromPhone } from "@/lib/cijene-api/nearby/nearby-shapes";
import type { INearbyProduct } from "@/lib/offline/prices/lookup/find-nearby";
import { nearbySearchItems } from "@/features/products/utils/prices/nearby-search-items";

function product(key: string, cents: number): INearbyProduct {
  const price = {
    productId: 1,
    date: "2026-12-10",
    priceCents: cents,
    specialCents: null,
  };

  return {
    askedKey: key,
    product: {
      id: 1,
      key,
      name: key,
      brand: null,
      amount: "1",
      unit: "l",
    },
    prices: [{ ...price, chain: "konzum", store: "1" }],
  };
}

const found = [product("b", 200), product("a", 100)];

describe("search results from the phone", () => {
  it("says which stores the price covers and is marked as from the phone", () => {
    const [first] = nearbySearchItems(found, {
      isFiltered: true,
      isPlaced: true,
    });

    expect(first.price).toEqual({
      minPrice: 2,
      maxPrice: 2,
      scope: "locations",
      savedDays: ["2026-12-10"],
    });
    expect(isFromPhone(first.product)).toBe(true);
  });
});
