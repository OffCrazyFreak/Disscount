import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { useWatchlistData } from "@/features/watchlist/hooks/use-watchlist-data";
import { httpError } from "@/test/backend/http-error";
import type { ProductResponse } from "@/lib/cijene-api/schemas";
import { priceDrop, shopPrice } from "@/test/fixtures/bell-fixtures";

const PRODUCT: ProductResponse = {
  ean: "3850104012345",
  brand: null,
  name: "Mlijeko",
  quantity: "1",
  unit: "l",
  aisle_id: null,
  chains: [],
};

const account = vi.hoisted(() => ({ hasUnverifiedAccount: false }));

const products = vi.hoisted(() => ({
  queries: [] as {
    isLoading: boolean;
    data?: unknown;
    error: Error | null;
    isError?: boolean;
    isEnabled?: boolean;
  }[],
}));

vi.mock("@/context/user-context", () => ({
  useUser: () => ({
    user: null,
    isAuthenticated: !account.hasUnverifiedAccount,
    isLoading: false,
    ...account,
  }),
}));

vi.mock("@/features/watchlist/hooks/use-watched-products", () => ({
  useWatchedProducts: () => ({
    watchlistQuery: { data: [] },
    groupedWatchlistItems: [
      { productApiId: "3850104012345", watchlistItems: [] },
    ],
    pinnedStoreChainCodes: [],
    hasPinnedStores: false,
    productQueries: products.queries,
  }),
}));

const bell = vi.hoisted(() => ({ data: undefined as unknown }));

vi.mock("@/lib/api/notifications/hooks", () => ({
  useBellQuery: () => ({ isLoading: false, dataUpdatedAt: 0, data: bell.data }),
}));

vi.mock("@/features/watchlist/hooks/use-watchlist-suggestions", () => ({
  useWatchlistSuggestions: () => ({
    shoppingListItemsLoading: false,
    filteredSuggestionItems: [],
  }),
}));

describe("useWatchlistData", () => {
  it("keeps cached prices when a background refetch fails", () => {
    products.queries = [
      { isLoading: false, data: PRODUCT, error: new Error("refetch failed") },
    ];

    const { result } = renderHook(() => useWatchlistData(""));

    expect(result.current.filteredItems[0].error).toBeNull();
    expect(result.current.filteredItems[0].product).toBe(PRODUCT);
  });

  it("reports the failure when there is nothing cached to show", () => {
    const failure = new Error("first load failed");
    products.queries = [{ isLoading: false, data: undefined, error: failure }];

    const { result } = renderHook(() => useWatchlistData(""));

    expect(result.current.filteredItems[0].error).toBe(failure);
  });

  it.each([
    [503, true],
    [404, false],
  ])(
    "tells a product that did not load from one not sold (%i)",
    (status, hasFailed) => {
      products.queries = [
        {
          isLoading: false,
          data: undefined,
          error: httpError(status),
          isError: true,
          isEnabled: true,
        },
      ];

      const { result } = renderHook(() => useWatchlistData(""));

      expect(result.current.filteredItems[0].hasFailed).toBe(hasFailed);
      expect(result.current.haveSomeFailed).toBe(hasFailed);
    },
  );

  it("does not call an unsaved product unavailable after a failed session check", () => {
    account.hasUnverifiedAccount = true;
    products.queries = [
      { isLoading: false, data: undefined, error: null, isEnabled: false },
    ];

    const { result } = renderHook(() => useWatchlistData(""));
    account.hasUnverifiedAccount = false;

    expect(result.current.filteredItems[0].hasFailed).toBe(true);
    expect(result.current.haveSomeFailed).toBe(true);
  });

  it("finds the price and the offer under the barcode the person watches", () => {
    products.queries = [{ isLoading: false, data: PRODUCT, error: null }];
    const offer = priceDrop("Mlijeko", [shopPrice("konzum", 240)], {
      productApiIds: ["3850104099999", PRODUCT.ean],
    });
    const price = {
      productApiId: PRODUCT.ean,
      bestAvgCents: 240,
      bestLowestCents: 240,
      usualCents: 300,
    };
    bell.data = {
      priceDrops: [priceDrop("Kava", [shopPrice("lidl", 1)]), offer],
      watchedPrices: [price],
    };

    const { result } = renderHook(() => useWatchlistData(""));

    expect(result.current.filteredItems[0]).toMatchObject({ offer, price });
  });
});
