import { waitFor } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import { http, HttpResponse } from "msw/http";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PRICE_ARCHIVE_START } from "@/constants/price-history";
import { useAllLocations, usePriceHistory } from "@/lib/cijene-api/hooks";
import { CIJENE_QUERY_KEYS } from "@/lib/cijene-api/keys";
import { server } from "@/test/msw-server";
import { renderHookWithProviders } from "@/test/render";
import { buildDateWindow } from "@/utils/format/date";

const EAN = "3850104012345";

const PRODUCT = {
  ean: EAN,
  brand: null,
  name: "Mlijeko",
  quantity: null,
  unit: null,
  chains: [],
};

function failEveryDay() {
  server.use(
    http.get("*/api/cijene/products/*", () =>
      HttpResponse.json({ error: "down" }, { status: 502 }),
    ),
  );
}

function newQueryClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

afterEach(() => {
  vi.useRealTimers();
});

describe("usePriceHistory", () => {
  it("moves the window to the new Zagreb day when a mounted tab crosses midnight", async () => {
    const requestedDates: string[] = [];
    server.use(
      http.get("*/api/cijene/products/*", ({ request }) => {
        requestedDates.push(
          new URL(request.url).searchParams.get("date") ?? "",
        );
        return HttpResponse.json(PRODUCT);
      }),
    );
    // Only Date is faked, so React Query and MSW keep their real timers.
    vi.useFakeTimers({
      toFake: ["Date"],
      now: new Date("2026-10-12T21:30:00Z"),
    });

    const { result, rerender } = renderHookWithProviders(
      () => usePriceHistory({ ean: EAN, days: 3 }),
      { queryClient: newQueryClient() },
    );

    await waitFor(() => expect(result.current.data).toHaveLength(3));
    expect(result.current.data.map((row) => row.date)).toEqual([
      "2026-10-10",
      "2026-10-11",
      "2026-10-12",
    ]);

    vi.setSystemTime(new Date("2026-10-12T22:30:00Z"));
    rerender();

    await waitFor(() =>
      expect(result.current.data.map((row) => row.date)).toEqual([
        "2026-10-11",
        "2026-10-12",
        "2026-10-13",
      ]),
    );
    expect(requestedDates).toContain("2026-10-13");
  });

  it("keeps the chart when a background refetch of cached history fails", async () => {
    const queryClient = newQueryClient();
    const dates = buildDateWindow(7, PRICE_ARCHIVE_START);
    // Stale from the start, so mounting refetches every day of the window.
    for (const date of dates) {
      queryClient.setQueryData(
        CIJENE_QUERY_KEYS.priceHistory(EAN, date),
        PRODUCT,
        { updatedAt: 0 },
      );
    }
    failEveryDay();

    const { result } = renderHookWithProviders(
      () => usePriceHistory({ ean: EAN, days: 7 }),
      { queryClient },
    );

    await waitFor(() =>
      expect(
        queryClient
          .getQueryCache()
          .find({ queryKey: CIJENE_QUERY_KEYS.priceHistory(EAN, dates[0]) })
          ?.state.status,
      ).toBe("error"),
    );

    expect(result.current.isError).toBe(false);
    expect(result.current.data).toHaveLength(dates.length);
  });

  it("hands the chart raw dates, which the chart formats per locale", () => {
    const queryClient = newQueryClient();
    const dates = buildDateWindow(7, PRICE_ARCHIVE_START);
    for (const date of dates) {
      queryClient.setQueryData(
        CIJENE_QUERY_KEYS.priceHistory(EAN, date),
        PRODUCT,
      );
    }

    const { result } = renderHookWithProviders(
      () => usePriceHistory({ ean: EAN, days: 7 }),
      { queryClient },
    );

    expect(result.current.data.map((row) => row.date)).toEqual(dates);
  });

  it("reports an error when a day has nothing cached to fall back on", async () => {
    failEveryDay();

    const { result } = renderHookWithProviders(
      () => usePriceHistory({ ean: EAN, days: 7 }),
      { queryClient: newQueryClient() },
    );

    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});

function store(chain: string, code: string, city: string | null) {
  return {
    chain,
    code,
    type: null,
    address: null,
    city,
    zipcode: null,
    phone: null,
    lat: null,
    lon: null,
    locationSource: null,
  };
}

describe("useAllLocations", () => {
  it("groups the saved store list by town, so the stores are not fetched a second time", async () => {
    let allStoresRequests = 0;
    server.use(
      http.get("*/api/cijene/store-directory", () =>
        HttpResponse.json({
          generatedAt: "2026-12-07T00:00:00Z",
          stores: [
            store("konzum", "1", "Zagreb"),
            store("lidl", "2", "Zagreb"),
            store("konzum", "3", "Split"),
            store("spar", "4", null),
          ],
        }),
      ),
      http.get("*/api/cijene/stores", () => {
        allStoresRequests++;
        return HttpResponse.json({ stores: [] });
      }),
    );

    const { result } = renderHookWithProviders(() => useAllLocations());

    await waitFor(() => expect(result.current.data).toHaveLength(2));
    expect(result.current.data[0]).toMatchObject({
      storeCount: 2,
      chains: ["konzum", "lidl"],
    });
    expect(allStoresRequests).toBe(0);
  });
});
