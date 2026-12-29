import { waitFor } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import { http, HttpResponse } from "msw/http";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useAllLocations, usePriceHistory } from "@/lib/cijene-api/hooks";
import { CIJENE_QUERY_KEYS } from "@/lib/cijene-api/keys";
import { server } from "@/test/msw-server";
import { renderHookWithProviders } from "@/test/render";

const EAN = "3850104012345";

const HISTORY = {
  from: "2026-09-14",
  to: "2026-09-15",
  items: [
    {
      key: EAN,
      canonicalKey: EAN,
      chains: [
        {
          chain: "konzum",
          points: [
            {
              date: "2026-09-14",
              avgPrice: { amountCents: 129, currency: "EUR" },
              minPrice: { amountCents: 129, currency: "EUR" },
              maxPrice: { amountCents: 129, currency: "EUR" },
              stores: 3,
            },
          ],
        },
      ],
    },
  ],
  coverage: [{ chain: "konzum", missingDates: [] }],
  meta: { version: "2026-09-15|2026-09-15T14:07:32Z" },
};

function failHistory() {
  server.use(
    http.get("*/api/cijene/price-history", () =>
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
  it("asks once for the period's Zagreb days and hands the chart one row per day", async () => {
    const requests: URLSearchParams[] = [];
    server.use(
      http.get("*/api/cijene/price-history", ({ request }) => {
        requests.push(new URL(request.url).searchParams);
        return HttpResponse.json(HISTORY);
      }),
    );
    // Only Date is faked, so React Query and MSW keep their real timers; 23:30 UTC is already the next day in Zagreb.
    vi.useFakeTimers({
      toFake: ["Date"],
      now: new Date("2026-12-12T23:30:00Z"),
    });

    const { result } = renderHookWithProviders(
      () => usePriceHistory(EAN, "3M"),
      { queryClient: newQueryClient() },
    );

    await waitFor(() => expect(result.current.data).toHaveLength(2));
    expect(requests).toHaveLength(1);
    expect(requests[0].get("eans")).toBe(EAN);
    expect(requests[0].get("from")).toBe("2026-09-15");
    expect(result.current.chains).toEqual(["konzum"]);
    expect(result.current.data[0].chains.konzum).toEqual({
      price: 1.29,
      stores: 3,
    });
  });

  it("keeps the chart when a background refetch of cached history fails", async () => {
    const queryClient = newQueryClient();
    const key = CIJENE_QUERY_KEYS.priceHistory([EAN], "1M");
    // Stale from the start, so mounting refetches.
    queryClient.setQueryData(key, HISTORY, { updatedAt: 0 });
    failHistory();

    const { result } = renderHookWithProviders(
      () => usePriceHistory(EAN, "1M"),
      { queryClient },
    );

    await waitFor(() =>
      expect(
        queryClient.getQueryCache().find({ queryKey: key })?.state.status,
      ).toBe("error"),
    );

    expect(result.current.hasFailed).toBe(false);
    expect(result.current.data).toHaveLength(2);
  });

  it("reports an error when nothing is cached to fall back on", async () => {
    failHistory();

    const { result } = renderHookWithProviders(
      () => usePriceHistory(EAN, "1Y"),
      { queryClient: newQueryClient() },
    );

    await waitFor(() => expect(result.current.hasFailed).toBe(true));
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
  it("groups the saved store list by town", async () => {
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
    );

    const { result } = renderHookWithProviders(() => useAllLocations());

    await waitFor(() => expect(result.current.data).toHaveLength(2));
    expect(result.current.data[0]).toMatchObject({
      storeCount: 2,
      chains: ["konzum", "lidl"],
    });
  });
});
