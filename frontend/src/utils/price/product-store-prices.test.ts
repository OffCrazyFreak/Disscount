import { describe, expect, it } from "vitest";

import type { PinnedStoreDto } from "@/lib/api/schemas/user/preferences";
import { chain, product } from "@/test/fixtures/price-fixtures";
import { findCheapestStoreFromProduct } from "@/utils/price/product-store-prices";

function pinned(...storeNames: string[]): PinnedStoreDto[] {
  return storeNames.map((storeName, index) => ({
    id: `pin-${index}`,
    userId: "user-1",
    storeApiId: `store-${index}`,
    storeName,
  }));
}

// avg_price is the third price argument; the min and max differ to show they are not what counts.
const milk = product([
  chain("konzum", 0.5, 2, 1.29),
  chain("lidl", 0.5, 2, 1.09),
  chain("spar", 0.1, 2, 1.19),
]);

describe("findCheapestStoreFromProduct", () => {
  it("picks the chain with the lowest average price", () => {
    expect(findCheapestStoreFromProduct(milk, [])).toBe("lidl");
    expect(findCheapestStoreFromProduct(milk, null)).toBe("lidl");
  });

  it("picks the cheapest pinned chain over a cheaper unpinned one", () => {
    expect(
      findCheapestStoreFromProduct(milk, pinned("Konzum Ilica", "Spar")),
    ).toBe("spar");
  });

  it("falls back to every chain when no pinned chain sells the product", () => {
    expect(findCheapestStoreFromProduct(milk, pinned("Kaufland"))).toBe("lidl");
  });

  it("keeps the first of two chains at the same price", () => {
    const tie = product([chain("konzum", 1), chain("lidl", 1)]);

    expect(findCheapestStoreFromProduct(tie, [])).toBe("konzum");
  });

  it("has no store for a product no chain sells", () => {
    expect(
      findCheapestStoreFromProduct(product([]), pinned("Lidl")),
    ).toBeNull();
  });
});
