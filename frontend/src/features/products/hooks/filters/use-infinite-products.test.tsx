import { act, waitFor } from "@testing-library/react";
import { delay } from "msw";
import { http, HttpResponse } from "msw/http";
import { onlineManager, QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

import * as files from "@/lib/offline/prices/files/price-files-store";
import * as lookup from "@/lib/offline/prices/lookup/ask-nearby";
import useFilteredProductPrices from "./use-filtered-product-prices";
import useInfiniteProducts from "@/features/products/hooks/filters/use-infinite-products";
import { PRODUCT_SEARCH_LIMIT } from "@/constants/products";
import { CIJENE_QUERY_KEYS } from "@/lib/cijene-api/keys";
import { toProductResponse } from "@/lib/cijene-api/schemas";
import { server } from "@/test/msw-server";
import { renderHookWithProviders } from "@/test/render";

const sugar = {
  ean: "3850104004421",
  brand: "Viro",
  name: "Šećer 1 kg",
  quantity: "1",
  unit: "kg",
  aisle_id: null,
  chains: [
    {
      chain: "konzum",
      code: "1",
      name: "Šećer 1 kg",
      brand: "Viro",
      category: "Šećer",
      unit: "kg",
      quantity: "1",
      min_price: "1.29",
      max_price: "1.49",
      avg_price: "1.39",
      price_date: "2026-11-01",
    },
  ],
};

function serveSearch(
  locationPrices: Record<string, { min: number; max: number }>,
  partial = false,
) {
  server.use(
    http.get("*/api/cijene/products", () =>
      HttpResponse.json({ products: [sugar] }),
    ),
    http.get("*/api/cijene/location-prices", () =>
      HttpResponse.json({ prices: locationPrices, partial }),
    ),
  );
}

let rebuiltAt = "2026-12-22 11:17:19+00";

beforeEach(() => {
  rebuiltAt = "2026-12-22 11:17:19+00";
  server.use(
    http.get("*/api/cijene/search-version", () =>
      HttpResponse.json({ rebuiltAt, current: true }),
    ),
  );
});

const inDakovo = {
  allowedChains: ["konzum"],
  selectedLocations: ["Đakovo"],
  selectedSourceCities: ["Đakovo"],
};

describe("useInfiniteProducts when the search does not load", () => {
  it("keeps a slow second town page visible to the offline fallback after an empty first one", async () => {
    const next = { ...sugar, ean: "3850000099999" };
    server.use(
      http.get("*/api/cijene/location-prices", async ({ request }) => {
        if (new URL(request.url).searchParams.get("eans") === next.ean)
          await delay("infinite");
        return HttpResponse.json({ prices: {}, partial: false });
      }),
    );
    const { result } = renderHookWithProviders(() =>
      useFilteredProductPrices({
        ...inDakovo,
        products: [sugar, next].map(toProductResponse),
        pageOf: new Map([
          [sugar.ean, 0],
          [next.ean, 1],
        ]),
      }),
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.missingRead?.fetchStatus).toBe("fetching");
  });

  it.each([true, false])(
    "uses the town's saved prices when only names loaded (partial: %s)",
    async (partial) => {
      serveSearch({}, partial);
      const day = new Date().toISOString().slice(0, 10);
      const held = vi.spyOn(files, "readHeld").mockResolvedValue({
        day,
        form: 1,
        prices: ["prices"],
        names: ["names"],
        bytes: 100,
        byContent: {},
        wantedAt: {},
        leftOut: [],
        checkedAt: Date.now(),
        heldSince: Date.now(),
      });
      const search = vi.spyOn(lookup, "askNearbySearch").mockResolvedValue([
        {
          askedKey: sugar.ean,
          product: {
            id: 1,
            key: sugar.ean,
            name: sugar.name,
            brand: sugar.brand,
            amount: "1",
            unit: "kg",
          },
          prices: [
            {
              productId: 1,
              chain: "konzum",
              store: "1",
              date: day,
              priceCents: 119,
              specialCents: null,
            },
          ],
        },
      ]);
      onTestFinished(() => {
        held.mockRestore();
        search.mockRestore();
        act(() => onlineManager.setOnline(true));
      });
      const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false } },
      });
      queryClient.setQueryData(CIJENE_QUERY_KEYS.storeDirectory, {
        stores: [{ city: "Đakovo", chain: "konzum", code: "1" }],
      });
      let placed = false;
      const { result, rerender } = renderHookWithProviders(
        () => useInfiniteProducts("šećer", placed ? inDakovo : undefined),
        { queryClient },
      );
      await waitFor(() => expect(result.current.total).toBe(1));
      expect(search).not.toHaveBeenCalled();
      if (!partial) act(() => onlineManager.setOnline(false));
      placed = true;
      rerender();
      await waitFor(() => expect(result.current.nearbyDay).toBe(day));
      expect(result.current.visibleItems[0].price).toMatchObject({
        scope: "locations",
        minPrice: 1.19,
      });
    },
  );

  it("reports a failure instead of zero results", async () => {
    server.use(
      http.get(
        "*/api/cijene/products",
        () => new HttpResponse(null, { status: 500 }),
      ),
    );

    const { result } = renderHookWithProviders(() =>
      useInfiniteProducts("šećer"),
    );

    await waitFor(() => expect(result.current.hasFailed).toBe(true));
    expect(result.current.isLoading).toBe(false);
  });

  it("reports a failure offline, where the search never starts", async () => {
    act(() => onlineManager.setOnline(false));
    onTestFinished(() => act(() => onlineManager.setOnline(true)));

    const { result } = renderHookWithProviders(() =>
      useInfiniteProducts("šećer"),
    );

    // The phone looks through its own saved prices first.
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.hasFailed).toBe(true);
  });

  it("reports a failure for a search typed offline after one with no matches", async () => {
    server.use(
      http.get("*/api/cijene/products", () =>
        HttpResponse.json({ products: [] }),
      ),
    );
    let query = "nema toga";
    const { result, rerender } = renderHookWithProviders(() =>
      useInfiniteProducts(query),
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    act(() => onlineManager.setOnline(false));
    onTestFinished(() => act(() => onlineManager.setOnline(true)));
    query = "šećer";
    rerender();

    await waitFor(() => expect(result.current.hasFailed).toBe(true));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.isRefreshing).toBe(false);
  });

  it("reports no failure for a search with no matches", async () => {
    server.use(
      http.get("*/api/cijene/products", () =>
        HttpResponse.json({ products: [] }),
      ),
    );

    const { result } = renderHookWithProviders(() =>
      useInfiniteProducts("šećer"),
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.hasFailed).toBe(false);
  });
});

describe("useInfiniteProducts outside the selected locations", () => {
  it("reports matches when the selected places price none of them", async () => {
    serveSearch({});

    const { result } = renderHookWithProviders(() =>
      useInfiniteProducts("šećer", inDakovo),
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.total).toBe(0);
    expect(result.current.hasMatchesOutsideLocations).toBe(true);
  });

  it("reports none when the chain filter rules the product out anywhere", async () => {
    serveSearch({});

    const { result } = renderHookWithProviders(() =>
      useInfiniteProducts("šećer", {
        ...inDakovo,
        allowedChains: [],
        selectedChains: ["spar"],
      }),
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.hasMatchesOutsideLocations).toBe(false);
  });

  it("reports none without a location filter", async () => {
    serveSearch({});

    const { result } = renderHookWithProviders(() =>
      useInfiniteProducts("šećer"),
    );

    await waitFor(() => expect(result.current.total).toBe(1));
    expect(result.current.hasMatchesOutsideLocations).toBe(false);
  });

  it("reports none when a selected city failed to answer", async () => {
    serveSearch({}, true);

    const { result } = renderHookWithProviders(() =>
      useInfiniteProducts("šećer", inDakovo),
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.hasPartialPriceData).toBe(true);
    expect(result.current.hasMatchesOutsideLocations).toBe(false);
  });
});

describe("useInfiniteProducts while the next search loads", () => {
  function serveSlowSugar() {
    server.use(
      http.get("*/api/cijene/products", async ({ request }) => {
        const q = new URL(request.url).searchParams.get("q");
        if (q !== "šećer") return HttpResponse.json({ products: [] });

        await delay(50);
        return HttpResponse.json({ products: [sugar] });
      }),
    );
  }

  it("keeps showing the previous results, marked as refreshing", async () => {
    serveSlowSugar();
    let q = "šećer";
    const { result, rerender } = renderHookWithProviders(() =>
      useInfiniteProducts(q),
    );
    await waitFor(() => expect(result.current.total).toBe(1));

    q = "šećer smeđi";
    rerender();

    expect(result.current.isRefreshing).toBe(true);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.visibleItems).toHaveLength(1);
  });

  it("stays loading when the previous search found nothing", async () => {
    serveSlowSugar();
    let q = "šećr";
    const { result, rerender } = renderHookWithProviders(() =>
      useInfiniteProducts(q),
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.total).toBe(0);

    q = "šećer";
    rerender();

    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(result.current.total).toBe(1));
    expect(result.current.isRefreshing).toBe(false);
  });

  it("stays loading when filters hid every previous result", async () => {
    serveSlowSugar();
    let q = "šećer";
    const { result, rerender } = renderHookWithProviders(() =>
      useInfiniteProducts(q, { allowedChains: ["spar"] }),
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.total).toBe(0);

    q = "šećer smeđi";
    rerender();

    expect(result.current.isRefreshing).toBe(true);
    expect(result.current.isLoading).toBe(true);
  });
});

describe("useInfiniteProducts with a category and a brand", () => {
  it("asks the backend for them, so a pick searches every match", async () => {
    let asked: URLSearchParams | undefined;
    server.use(
      http.get("*/api/cijene/products", ({ request }) => {
        asked = new URL(request.url).searchParams;

        return HttpResponse.json({ products: [sugar] });
      }),
    );

    const { result } = renderHookWithProviders(() =>
      useInfiniteProducts("šećer", {
        selectedCategories: ["staples/sugar", "bakery"],
        selectedBrands: ["Viro, d.d."],
      }),
    );

    await waitFor(() => expect(result.current.total).toBe(1));
    expect(asked?.getAll("category")).toEqual(["bakery", "staples/sugar"]);
    expect(asked?.getAll("brand")).toEqual(["Viro, d.d."]);
  });
});

describe("useInfiniteProducts paging", () => {
  it("asks for the next page once a full page has been scrolled through", async () => {
    const pages: string[] = [];
    const fullPage = Array.from({ length: 100 }, (_, i) => ({
      ...sugar,
      ean: `38500000${String(i).padStart(5, "0")}`,
    }));

    server.use(
      http.get("*/api/cijene/products", ({ request }) => {
        const page = new URL(request.url).searchParams.get("page") ?? "0";
        pages.push(page);

        return HttpResponse.json({
          products:
            page === "0" ? fullPage : [{ ...sugar, ean: "3850000099999" }],
        });
      }),
    );

    const { result } = renderHookWithProviders(() =>
      useInfiniteProducts("šećer", { sort: "unit_price" }),
    );

    await waitFor(() => expect(result.current.visibleItems).toHaveLength(50));
    expect(result.current.isTruncated).toBe(true);

    window.dispatchEvent(new Event("scroll"));

    await waitFor(() => expect(result.current.total).toBe(101));
    expect(new Set(pages)).toEqual(new Set(["0", "1"]));
    expect(result.current.isTruncated).toBe(false);
  });
});

describe("useInfiniteProducts place prices across pages", () => {
  it("keeps the first page's prices when the next page's prices fail", async () => {
    const fullPage = Array.from({ length: 100 }, (_, i) => ({
      ...sugar,
      ean: `38500000${String(i).padStart(5, "0")}`,
    }));
    const nextEan = "3850000099999";

    server.use(
      http.get("*/api/cijene/products", ({ request }) => {
        const page = new URL(request.url).searchParams.get("page") ?? "0";

        return HttpResponse.json({
          products: page === "0" ? fullPage : [{ ...sugar, ean: nextEan }],
        });
      }),
      http.get("*/api/cijene/location-prices", ({ request }) => {
        const eans =
          new URL(request.url).searchParams.get("eans")?.split(",") ?? [];

        if (eans.includes(nextEan))
          return new HttpResponse(null, { status: 500 });

        return HttpResponse.json({
          prices: Object.fromEntries(
            eans.map((ean) => [ean, { min: 1.29, max: 1.49 }]),
          ),
          partial: false,
        });
      }),
    );

    const { result } = renderHookWithProviders(() =>
      useInfiniteProducts("šećer", inDakovo),
    );

    await waitFor(() => expect(result.current.visibleItems).toHaveLength(50));
    window.dispatchEvent(new Event("scroll"));

    await waitFor(() => expect(result.current.hasPartialPriceData).toBe(true));
    expect(result.current.total).toBe(100);
    expect(result.current.hasFailed).toBe(false);
  });
});

describe("useInfiniteProducts place prices per search page", () => {
  it("never asks again for a page's prices when a chain filter thins it", async () => {
    const asked: string[] = [];
    const fullPage = Array.from({ length: 100 }, (_, i) => ({
      ...sugar,
      ean: `38500000${String(i).padStart(5, "0")}`,
      chains: [{ ...sugar.chains[0]!, chain: i < 60 ? "konzum" : "spar" }],
    }));

    server.use(
      http.get("*/api/cijene/products", ({ request }) => {
        const page = new URL(request.url).searchParams.get("page") ?? "0";

        return HttpResponse.json({
          products:
            page === "0" ? fullPage : [{ ...sugar, ean: "3850000099999" }],
        });
      }),
      http.get("*/api/cijene/location-prices", ({ request }) => {
        const eans =
          new URL(request.url).searchParams.get("eans")?.split(",") ?? [];
        asked.push(eans.join(","));

        return HttpResponse.json({
          prices: Object.fromEntries(
            eans.map((ean) => [ean, { min: 1.29, max: 1.49 }]),
          ),
          partial: false,
        });
      }),
    );

    const { result } = renderHookWithProviders(() =>
      useInfiniteProducts("šećer", inDakovo),
    );

    await waitFor(() => expect(result.current.visibleItems).toHaveLength(50));
    window.dispatchEvent(new Event("scroll"));

    await waitFor(() => expect(result.current.total).toBe(61));
    expect(asked.filter((eans) => eans.includes("3850000000000"))).toHaveLength(
      1,
    );
  });
});

describe("useInfiniteProducts after the search table is rebuilt", () => {
  const before = "2026-12-22 11:17:19+00";
  const after = "2026-12-23 08:48:05+00";

  function serveCountedSugar() {
    const searchedFor: (string | null)[] = [];

    server.use(
      http.get("*/api/cijene/products", ({ request }) => {
        searchedFor.push(new URL(request.url).searchParams.get("v"));

        return HttpResponse.json({ products: [sugar] });
      }),
    );

    return searchedFor;
  }

  function clientKnowing(version: string) {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    queryClient.setQueryData(CIJENE_QUERY_KEYS.searchVersion, version);

    return queryClient;
  }

  it("fetches a shown search again once the backend reports a new rebuild", async () => {
    const searchedFor = serveCountedSugar();
    const queryClient = clientKnowing(before);
    const { result } = renderHookWithProviders(
      () => useInfiniteProducts("šećer", {}),
      { queryClient },
    );

    await waitFor(() => expect(result.current.total).toBe(1));

    rebuiltAt = after;
    await queryClient.refetchQueries({
      queryKey: CIJENE_QUERY_KEYS.searchVersion,
    });

    await waitFor(() => expect(searchedFor).toEqual([before, after]));
  });

  it("fetches a saved search again when it opens under a newer rebuild", async () => {
    const searchedFor = serveCountedSugar();
    const queryClient = clientKnowing(before);
    const first = renderHookWithProviders(
      () => useInfiniteProducts("šećer", {}),
      { queryClient },
    );

    await waitFor(() => expect(first.result.current.total).toBe(1));
    first.unmount();

    rebuiltAt = after;
    queryClient.setQueryData(CIJENE_QUERY_KEYS.searchVersion, after);

    const again = renderHookWithProviders(
      () => useInfiniteProducts("šećer", {}),
      { queryClient },
    );

    await waitFor(() => expect(searchedFor).toEqual([before, after]));
    expect(again.result.current.total).toBe(1);
  });

  it("fetches a restored search again when the device had lost the rebuild it compares with", async () => {
    const searchedFor = serveCountedSugar();
    const queryClient = clientKnowing(before);
    const first = renderHookWithProviders(
      () => useInfiniteProducts("šećer", {}),
      { queryClient },
    );

    await waitFor(() => expect(first.result.current.total).toBe(1));
    first.unmount();

    rebuiltAt = after;
    queryClient.removeQueries({ queryKey: CIJENE_QUERY_KEYS.searchVersion });

    renderHookWithProviders(() => useInfiniteProducts("šećer", {}), {
      queryClient,
    });

    await waitFor(() => expect(searchedFor).toEqual([before, after]));
  });

  it("asks again for the city prices of a shown search after a new rebuild", async () => {
    const pricedFor: (string | null)[] = [];
    const queryClient = clientKnowing(before);

    serveSearch({});
    server.use(
      http.get("*/api/cijene/location-prices", ({ request }) => {
        pricedFor.push(new URL(request.url).searchParams.get("v"));

        return HttpResponse.json({
          prices: { [sugar.ean]: { min: 1.29, max: 1.49 } },
          partial: false,
        });
      }),
    );

    const { result } = renderHookWithProviders(
      () => useInfiniteProducts("šećer", inDakovo),
      { queryClient },
    );

    await waitFor(() => expect(result.current.total).toBe(1));

    rebuiltAt = after;
    await queryClient.refetchQueries({
      queryKey: CIJENE_QUERY_KEYS.searchVersion,
    });

    await waitFor(() => expect(pricedFor).toEqual([before, after]));
  });

  it("asks again when a new rebuild is reported while the first request still runs", async () => {
    const searchedFor: (string | null)[] = [];
    const queryClient = clientKnowing(before);

    server.use(
      http.get("*/api/cijene/products", async ({ request }) => {
        searchedFor.push(new URL(request.url).searchParams.get("v"));
        await delay(100);

        return HttpResponse.json({ products: [sugar] });
      }),
    );

    const { result } = renderHookWithProviders(
      () => useInfiniteProducts("šećer", {}),
      { queryClient },
    );

    await waitFor(() => expect(searchedFor).toHaveLength(1));
    rebuiltAt = after;
    await queryClient.refetchQueries({
      queryKey: CIJENE_QUERY_KEYS.searchVersion,
    });

    await waitFor(() => expect(searchedFor).toEqual([before, after]));
    await waitFor(() => expect(result.current.total).toBe(1));
  });

  it("asks again for a search saved before pages carried a rebuild", async () => {
    const searchedFor = serveCountedSugar();
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    queryClient.setQueryData(
      CIJENE_QUERY_KEYS.productSearchPages({
        q: "šećer",
        limit: PRODUCT_SEARCH_LIMIT,
        sort: "best",
      }),
      { pages: [{ products: [sugar] }], pageParams: [0] },
    );

    renderHookWithProviders(() => useInfiniteProducts("šećer", {}), {
      queryClient,
    });

    await waitFor(() => expect(searchedFor).toEqual([before]));
  });
});
