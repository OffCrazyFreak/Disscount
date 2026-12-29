import { waitFor } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import { http, HttpResponse } from "msw/http";
import { describe, expect, it, vi } from "vitest";

import { useShoppingListPriceHistory } from "@/features/shopping-lists/detail/hooks/use-shopping-list-price-history";
import type { ShoppingListDto } from "@/lib/api/types";
import { CIJENE_QUERY_KEYS } from "@/lib/cijene-api/keys";
import { server } from "@/test/msw-server";
import { renderHookWithProviders } from "@/test/render";
import { UNSET_ITEM_FIELDS } from "@/test/backend/unset-item-fields";

vi.mock("@/context/user-context", () => ({
  useUser: () => ({ user: null }),
}));

const EAN = "3850104012345";

const LIST: ShoppingListDto = {
  id: "list-1",
  title: "Tjedni",
  ownerId: null,
  linkAccess: null,
  myAccess: "OWNER",
  aisleOrder: null,
  createdAt: "2026-10-27T00:00:00",
  updatedAt: "2026-10-27T00:00:00",
  items: [
    {
      ...UNSET_ITEM_FIELDS,
      id: "milk",
      ean: EAN,
      name: "Mlijeko",
      amount: 1,
      isChecked: false,
      shoppingListId: "list-1",
      createdAt: "2026-10-27T00:00:00",
    },
  ],
};

function historyAnswer(eans: string[]) {
  return {
    from: "2026-12-01",
    to: "2026-12-02",
    items: eans.map((key) => ({
      key,
      canonicalKey: key,
      chains: [
        {
          chain: "konzum",
          points: [
            {
              date: "2026-12-01",
              avgPrice: { amountCents: 100, currency: "EUR" },
              minPrice: { amountCents: 100, currency: "EUR" },
              maxPrice: { amountCents: 100, currency: "EUR" },
              stores: 1,
            },
          ],
        },
      ],
    })),
    coverage: [{ chain: "konzum", missingDates: [] }],
    meta: { version: "2026-12-02|2026-12-02T14:07:32Z" },
  };
}

function listOf(count: number): ShoppingListDto {
  return {
    ...LIST,
    items: Array.from({ length: count }, (_, index) => ({
      ...LIST.items[0],
      id: `item-${index}`,
      ean: String(3850104000000 + index),
    })),
  };
}

describe("useShoppingListPriceHistory", () => {
  it("asks for a long list in pages of 100 products and charts every product", async () => {
    const pages: string[][] = [];
    server.use(
      http.get("*/api/cijene/price-history", ({ request }) => {
        const eans = new URL(request.url).searchParams.get("eans")!.split(",");
        pages.push(eans);
        return HttpResponse.json(historyAnswer(eans));
      }),
    );

    const { result } = renderHookWithProviders(
      () => useShoppingListPriceHistory(listOf(150), "3M"),
      {
        queryClient: new QueryClient({
          defaultOptions: { queries: { retry: false } },
        }),
      },
    );

    await waitFor(() => expect(result.current.chartData).toHaveLength(2));
    expect(pages.map((page) => page.length).sort()).toEqual([100, 50]);
    expect(Object.keys(result.current.chartData[0])).toHaveLength(151);
    expect(result.current.availableChains).toEqual(["konzum"]);
  });

  it("keeps the chart when a background refetch of cached history fails", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const key = CIJENE_QUERY_KEYS.priceHistory([EAN], "1M");
    // Stale from the start, so mounting refetches.
    queryClient.setQueryData(key, historyAnswer([EAN]), { updatedAt: 0 });
    server.use(
      http.get("*/api/cijene/price-history", () =>
        HttpResponse.json({ error: "down" }, { status: 502 }),
      ),
    );

    const { result } = renderHookWithProviders(
      () => useShoppingListPriceHistory(LIST, "1M"),
      { queryClient },
    );

    await waitFor(() =>
      expect(
        queryClient.getQueryCache().find({ queryKey: key })?.state.status,
      ).toBe("error"),
    );

    expect(result.current.hasFailed).toBe(false);
    expect(result.current.chartData).toHaveLength(2);
  });
});
