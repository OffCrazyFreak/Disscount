import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";

import { usePriceHistoryChart } from "@/features/products/detail/hooks/use-price-history-chart";
import { usePriceHistory } from "@/lib/cijene-api/hooks";
import type { ProductResponse } from "@/lib/cijene-api/schemas";

vi.mock("@/context/user-context", () => ({ useUser: () => ({}) }));
vi.mock("@/lib/cijene-api/hooks", () => ({ usePriceHistory: vi.fn() }));

function productSoldIn(...chains: string[]) {
  return {
    ean: "5449000000996",
    chains: chains.map((chain) => ({ chain })),
  } as ProductResponse;
}

describe("usePriceHistoryChart", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(usePriceHistory).mockReturnValue({
      data: [],
      chains: ["konzum", "spar"],
      isLoading: false,
      hasFailed: false,
    });
  });

  it("opens on three months of the chains that sell the product", () => {
    const { result } = renderHook(() =>
      usePriceHistoryChart(productSoldIn("konzum")),
    );

    expect(result.current.chartPrefs).toEqual({
      period: "3M",
      chains: ["konzum"],
    });
  });

  it("opens on the whole history of every past chain once no store sells the product", () => {
    const { result } = renderHook(() => usePriceHistoryChart(productSoldIn()));

    expect(usePriceHistory).toHaveBeenLastCalledWith("5449000000996", "ALL");
    expect(result.current.chartPrefs).toEqual({
      period: "ALL",
      chains: ["konzum", "spar"],
    });
  });

  it("ignores a saved period that no longer exists once no store sells the product", () => {
    localStorage.setItem(
      "pingai_app",
      JSON.stringify({
        productsPreferences: { "5449000000996": { period: "1W" } },
      }),
    );

    const { result } = renderHook(() => usePriceHistoryChart(productSoldIn()));

    expect(result.current.chartPrefs.period).toBe("ALL");
  });
});
