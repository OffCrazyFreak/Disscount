import { act, waitFor } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import { http, HttpResponse } from "msw/http";
import { describe, expect, it } from "vitest";

import useSearchedProducts from "@/features/products/hooks/filters/use-searched-products";
import { CIJENE_QUERY_KEYS } from "@/lib/cijene-api/keys";
import { startSearch } from "@/lib/cijene-api/query-hooks";
import {
  brandsInAddress,
  categoriesInAddress,
  searchInAddress,
  sortInAddress,
} from "@/lib/cijene-api/utils/search-in-address";
import { server } from "@/test/msw-server";
import { product } from "@/test/fixtures/price-fixtures";
import { renderHookWithProviders } from "@/test/render";

const REBUILT_AT = "2026-12-22 11:17:19+00";

function serveSearch() {
  const asked: string[] = [];

  server.use(
    http.get("*/api/cijene/products", ({ request }) => {
      asked.push(new URL(request.url).search);

      return HttpResponse.json({
        products: [product([], { ean: "3850108020090", name: "Mlijeko" })],
      });
    }),
    http.get("*/api/cijene/search-version", () =>
      HttpResponse.json({ rebuiltAt: REBUILT_AT, current: true }),
    ),
  );

  return asked;
}

describe("useSearchedProducts after a search the field already sent", () => {
  it.each([
    "q=mlijeko",
    "q=%20mlijeko%20&sort=price_asc&brand=Vindija&brand=Dukat&category=dairy-eggs",
    "q=mlijeko&category=a-chains-own-category&chain=konzum&sort=unknown",
  ])("asks nothing twice for %s", async (query) => {
    const asked = serveSearch();
    const address = new URLSearchParams(query);
    const client = new QueryClient();
    client.setQueryData(CIJENE_QUERY_KEYS.searchVersion, REBUILT_AT);

    startSearch(client, searchInAddress(address));

    const { result } = renderHookWithProviders(
      () =>
        useSearchedProducts(address.get("q") ?? "", {
          sort: sortInAddress(address),
          selectedCategories: categoriesInAddress(address),
          selectedBrands: brandsInAddress(address),
        }),
      { queryClient: client },
    );

    await waitFor(() => expect(result.current.allProducts).toHaveLength(1));
    expect(asked).toHaveLength(1);
  });

  it("sends the selected chains and exact towns for price ordering", async () => {
    const asked = serveSearch();
    const { result } = renderHookWithProviders(() =>
      useSearchedProducts("mlijeko", {
        sort: "price_asc",
        selectedCategories: [],
        selectedBrands: [],
        allowedChains: [" Spar ", "Konzum"],
        cities: [" Zagreb ", "Split", "Zagreb"],
      }),
    );
    await waitFor(() => expect(result.current.allProducts).toHaveLength(1));
    const query = new URLSearchParams(asked[0]);
    expect(query.get("chains")).toBe("konzum,spar");
    expect(query.getAll("city")).toEqual(["Split", "Zagreb"]);
  });

  it("keeps the single barcode lookup for the card filters", async () => {
    const asked = serveSearch();
    const { result } = renderHookWithProviders(() =>
      useSearchedProducts("3850108020090", {
        sort: "price_asc",
        selectedCategories: [],
        selectedBrands: [],
        allowedChains: ["Spar"],
        cities: ["Split"],
      }),
    );
    await waitFor(() => expect(result.current.allProducts).toHaveLength(1));
    expect(new URLSearchParams(asked[0]).has("chains")).toBe(false);
    expect(new URLSearchParams(asked[0]).has("city")).toBe(false);
  });

  it.each(["Spar", ""])(
    "checks other towns only after an empty local price search, keeping the selected chains (%s)",
    async (chain) => {
      serveSearch();
      const seen: URLSearchParams[] = [];
      server.use(
        http.get("*/api/cijene/products", ({ request }) => {
          const params = new URL(request.url).searchParams;
          seen.push(params);
          return HttpResponse.json({
            products: params.has("city") ? [] : [product([])],
          });
        }),
      );
      const { result } = renderHookWithProviders(() =>
        useSearchedProducts("mlijeko", {
          sort: "price_asc",
          selectedCategories: [],
          selectedBrands: [],
          allowedChains: chain ? [chain] : [],
          cities: ["Split"],
          outsideChains: ["Spar", "Konzum"],
        }),
      );
      await waitFor(() => expect(result.current.foundElsewhere).toBe(true));
      expect(result.current.allProducts).toHaveLength(0);
      expect(seen.map((params) => params.get("sort"))).toEqual([
        "price_asc",
        "price_asc",
      ]);
      expect(seen.map((params) => params.get("chains"))).toEqual([
        chain ? "spar" : "none",
        "konzum,spar",
      ]);
    },
  );

  it("leaves the search to the page while no rebuild is known", async () => {
    const asked = serveSearch();

    startSearch(
      new QueryClient(),
      searchInAddress(new URLSearchParams("q=mlijeko")),
    );
    await act(async () => {});

    expect(asked).toEqual([]);
  });

  it("sends nothing for an emptied field", async () => {
    const asked = serveSearch();

    const client = new QueryClient();
    client.setQueryData(CIJENE_QUERY_KEYS.searchVersion, REBUILT_AT);

    startSearch(client, searchInAddress(new URLSearchParams("q=")));
    await act(async () => {});

    expect(asked).toEqual([]);
  });
});
