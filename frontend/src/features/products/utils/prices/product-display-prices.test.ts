import { describe, expect, it } from "vitest";

import { getDisplayPrices } from "@/features/products/utils/prices/product-display-prices";
import type { ProductResponse } from "@/lib/cijene-api/schemas";
import { chain } from "@/test/fixtures/price-fixtures";

const product: ProductResponse = {
  ean: "1",
  brand: null,
  name: null,
  quantity: "2",
  unit: "l",
  aisle_id: null,
  chains: [chain("konzum", 1, 3)],
};

describe("getDisplayPrices", () => {
  it("falls back to the product's own prices when no list price is given", () => {
    expect(getDisplayPrices(product, undefined)).toEqual({
      minPrice: 1,
      maxPrice: 3,
      minPricePerUnit: 0.5,
      maxPricePerUnit: 1.5,
    });
  });

  it("uses the list price override and derives unit prices from it", () => {
    const price = { minPrice: 2, maxPrice: 4, scope: "chains" as const };

    expect(getDisplayPrices(product, price)).toEqual({
      minPrice: 2,
      maxPrice: 4,
      minPricePerUnit: 1,
      maxPricePerUnit: 2,
    });
  });

  it("shows no price when the filters left none", () => {
    expect(getDisplayPrices(product, null)).toEqual({
      minPrice: null,
      maxPrice: null,
      minPricePerUnit: undefined,
      maxPricePerUnit: undefined,
    });
  });
});
