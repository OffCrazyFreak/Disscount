import { describe, expect, it } from "vitest";

import { isFromPhone } from "@/lib/cijene-api/nearby/nearby-shapes";
import type { INearbyProduct } from "@/lib/offline/prices/lookup/find-nearby";
import {
  type INearbyShape,
  nearbySearchItems,
} from "@/features/products/utils/nearby-search-items";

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
const plain: INearbyShape = {
  sort: "best",
  isFiltered: false,
  isPlaced: false,
};

function keys(shape: Partial<INearbyShape>) {
  return nearbySearchItems(found, { ...plain, ...shape }).map(
    (item) => item.product.ean,
  );
}

describe("search results from the phone", () => {
  it("keeps the order of the search unless a price or name order is picked", () => {
    expect(keys({})).toEqual(["b", "a"]);
    expect(keys({ sort: "price_asc" })).toEqual(["a", "b"]);
    expect(keys({ sort: "name" })).toEqual(["a", "b"]);
  });

  it("says which stores the price covers and is marked as from the phone", () => {
    const [first] = nearbySearchItems(found, {
      sort: "best",
      isFiltered: true,
      isPlaced: true,
    });

    expect(first.price).toEqual({
      minPrice: 2,
      maxPrice: 2,
      scope: "locations",
    });
    expect(isFromPhone(first.product)).toBe(true);
  });
});
