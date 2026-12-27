import { act } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useProductDetail } from "@/features/products/detail/hooks/use-product-detail";
import type { ProductResponse } from "@/lib/cijene-api/schemas";
import { renderHookWithProviders } from "@/test/render";
import { chain } from "@/test/fixtures/price-fixtures";

const SUGAR: ProductResponse = {
  ean: "3850104004421",
  brand: "Viro",
  name: "Šećer 1 kg",
  quantity: "1",
  unit: "kg",
  aisle_id: null,
  chains: [chain("spar", 1.2), chain("konzum", 1.4)],
};

// Offline: the session check failed, so only the saved profile names the pinned stores.
vi.mock("@/context/user-context", () => ({
  useUser: () => ({
    user: null,
    accountUser: {
      pinnedStores: [{ storeApiId: "konzum", storeName: "Konzum Ilica" }],
    },
  }),
}));

type QueryStatus = "pending" | "error" | "success";
type FetchStatus = "idle" | "fetching" | "paused";

const productQuery = vi.hoisted(() => ({
  status: "success" as QueryStatus,
  fetchStatus: "idle" as FetchStatus,
}));

const prices = vi.hoisted(() => ({
  isAsked: false,
  data: { store_prices: [] } as { store_prices: never[] } | undefined,
  fetchStatus: "idle" as "idle" | "fetching" | "paused",
}));

vi.mock("@/lib/cijene-api", () => ({
  default: {
    useGetProductByEan: () => ({
      data: productQuery.status === "success" ? SUGAR : undefined,
      isLoading: false,
      error: null,
      status: productQuery.status,
      fetchStatus: productQuery.fetchStatus,
    }),
    useGetPrices: (_params: unknown, { enabled }: { enabled: boolean }) => {
      prices.isAsked = enabled;

      return {
        data: prices.data,
        isLoading: false,
        error: null,
        dataUpdatedAt: 0,
        fetchStatus: prices.fetchStatus,
      };
    },
  },
}));

// Geolocation is a boundary the suite cannot run; the stores order needs no origin.
vi.mock("@/hooks/geo/use-distance-sort", () => ({
  useDistanceSort: () => ({ sortMode: "stores", distanceByChain: undefined }),
}));

// The browser never gets idle here, so only a visitor's own step can ask for the stores.
vi.mock("@/hooks/runtime/use-is-idle-reached", () => ({
  default: () => false,
}));

describe("useProductDetail", () => {
  beforeEach(() => {
    productQuery.status = "success";
    productQuery.fetchStatus = "idle";
    prices.data = { store_prices: [] };
    prices.fetchStatus = "idle";
  });

  it("offline, leads with the saved profile's pinned chain", () => {
    const { result } = renderHookWithProviders(() =>
      useProductDetail(SUGAR.ean),
    );

    expect(result.current.sortedChains.map((item) => item.chain)).toEqual([
      "konzum",
      "spar",
    ]);
  });

  it("asks for the store prices as soon as a chain is opened, not while the page draws", () => {
    prices.data = undefined;

    const { result } = renderHookWithProviders(() =>
      useProductDetail(SUGAR.ean),
    );

    expect(prices.isAsked).toBe(false);
    expect(result.current.pricesLoading).toBe(true);

    act(() => result.current.loadStores());

    expect(prices.isAsked).toBe(true);
  });

  it("offline with no saved prices, says so instead of reporting no stores", () => {
    prices.data = undefined;
    prices.fetchStatus = "paused";

    const { result } = renderHookWithProviders(() =>
      useProductDetail(SUGAR.ean),
    );

    expect(result.current.pricesOffline).toBe(true);
  });

  it("offline with saved prices, keeps showing them", () => {
    prices.fetchStatus = "paused";

    const { result } = renderHookWithProviders(() =>
      useProductDetail(SUGAR.ean),
    );

    expect(result.current.pricesOffline).toBe(false);
  });

  it.each<[QueryStatus, FetchStatus, boolean]>([
    ["pending", "paused", true],
    ["pending", "fetching", false],
    ["error", "paused", false],
    ["success", "paused", false],
  ])(
    "with the product %s and its request %s, reports offline as %s",
    (status, fetchStatus, offline) => {
      productQuery.status = status;
      productQuery.fetchStatus = fetchStatus;

      const { result } = renderHookWithProviders(() =>
        useProductDetail(SUGAR.ean),
      );

      expect(result.current.productOffline).toBe(offline);
    },
  );
});
