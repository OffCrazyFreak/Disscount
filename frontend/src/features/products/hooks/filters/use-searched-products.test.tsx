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
