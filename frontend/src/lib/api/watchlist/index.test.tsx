import { waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw/http";
import { describe, expect, it } from "vitest";
import { ZodError } from "zod";

import watchlistService, { putWatchlistItem } from "@/lib/api/watchlist";
import { WatchType } from "@/lib/api/types";
import { server } from "@/test/msw-server";
import { renderHookWithProviders } from "@/test/render";

const storedItem = {
  id: "9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a",
  userId: "user-1",
  productApiId: "3850123456789",
  watchType: WatchType.percentage,
  thresholdValue: 10,
  createdAt: "2026-11-03T09:00:00",
  updatedAt: null,
};

const request = {
  productApiId: storedItem.productApiId,
  watchType: WatchType.percentage,
  thresholdValue: 10,
};

// Both list queries are module private, so they are reached through the hooks that own them.
const listQueries: [
  string,
  string,
  () => { data?: unknown; error: unknown },
][] = [
  [
    "the current user's watchlist",
    "*/api/watchlist/me",
    () => watchlistService.useGetCurrentUserWatchlist(),
  ],
  [
    "a product's watchlist items",
    "*/api/watchlist/product/:productApiId",
    () =>
      watchlistService.useGetWatchlistItemsByProductApiId(
        storedItem.productApiId,
      ),
  ],
];

describe("watchlist fetchers", () => {
  it("returns an item the backend sent in the expected shape", async () => {
    server.use(
      http.put("*/api/watchlist/:id", () => HttpResponse.json(storedItem)),
    );

    await expect(putWatchlistItem(storedItem.id, request)).resolves.toEqual(
      storedItem,
    );
  });

  it("rejects an item with a watch type the client does not know", async () => {
    server.use(
      http.put("*/api/watchlist/:id", () =>
        HttpResponse.json({ ...storedItem, watchType: "RELATIVE" }),
      ),
    );

    await expect(
      putWatchlistItem(storedItem.id, request),
    ).rejects.toBeInstanceOf(ZodError);
  });

  it.each(listQueries)("parses %s", async (_name, route, useQuery) => {
    server.use(http.get(route, () => HttpResponse.json([storedItem])));

    const { result } = renderHookWithProviders(useQuery);

    await waitFor(() => expect(result.current.data).toEqual([storedItem]));
  });

  it.each(listQueries)(
    "rejects %s with a drifted item",
    async (_name, route, useQuery) => {
      const { createdAt: _omitted, ...drifted } = storedItem;
      server.use(http.get(route, () => HttpResponse.json([drifted])));

      const { result } = renderHookWithProviders(useQuery);

      await waitFor(() =>
        expect(result.current.error).toBeInstanceOf(ZodError),
      );
    },
  );
});
