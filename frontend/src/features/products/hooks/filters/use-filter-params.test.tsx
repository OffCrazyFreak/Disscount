import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const navigation = vi.hoisted(() => ({
  params: new URLSearchParams("q=mlijeko&chain=lidl"),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => navigation.params,
}));

const { default: useFilterParams } =
  await import("@/features/products/hooks/filters/use-filter-params");

describe("useFilterParams", () => {
  it("keeps the same setters across renders", () => {
    const { result, rerender } = renderHook(() => useFilterParams());
    const first = result.current;

    rerender();

    expect(result.current.setFilter).toBe(first.setFilter);
    expect(result.current.setFilters).toBe(first.setFilters);
    expect(result.current.clearFilters).toBe(first.clearFilters);
  });

  it("writes one param per value and keeps the others", () => {
    window.history.replaceState(null, "", "/en/products?q=mlijeko&chain=lidl");
    const { result } = renderHook(() => useFilterParams());

    result.current.setFilter("brand", ["Dukat", "Vindija"]);

    expect(window.location.pathname + window.location.search).toBe(
      "/en/products?q=mlijeko&chain=lidl&brand=Dukat&brand=Vindija",
    );
  });
});
