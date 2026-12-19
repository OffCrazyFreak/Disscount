import type { UseQueryResult } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";

import { buildWatchlistNotifications } from "@/context/notifications/build-watchlist-notifications";
import { WatchType, type WatchlistItemDto } from "@/lib/api/types";
import type { ProductResponse } from "@/lib/cijene-api/schemas";
import type { IGroupedWatchlistItems } from "@/lib/watchlist/watchlist-types";
import { chain, product } from "@/test/fixtures/price-fixtures";

function watched(
  productApiId: string,
  watchType: WatchType,
  thresholdValue: number,
): IGroupedWatchlistItems {
  const item: WatchlistItemDto = {
    id: `watch-${productApiId}`,
    userId: "user-1",
    productApiId,
    watchType,
    thresholdValue,
    createdAt: "2026-11-01T09:00:00",
    updatedAt: null,
  };

  return { productApiId, watchlistItems: [item] };
}

function loaded(data: ProductResponse | undefined, isLoading = false) {
  return { data, isLoading } as UseQueryResult<ProductResponse>;
}

// Average 2.00; Konzum is 0.50 (25%) under it, Lidl 1.00 (50%).
const milk = product([chain("konzum", 1.5, 1.5, 2), chain("lidl", 1, 1, 2)], {
  ean: "milk",
  name: "Mlijeko",
});

// Average 2.50; Spar is 0.30 (12%) under it.
const bread = product([chain("spar", 2.2, 2.2, 2.5)], {
  ean: "bread",
  name: "Kruh",
});

describe("buildWatchlistNotifications", () => {
  it("leads with the store that saves the most", () => {
    const { notifications } = buildWatchlistNotifications(
      [watched("milk", WatchType.percentage, 10)],
      [loaded(milk)],
      [],
      false,
    );

    expect(notifications).toHaveLength(1);
    expect(
      notifications[0].discountedStores.map((store) => store.discountAmount),
    ).toEqual([1, 0.5]);
    expect(notifications[0].bestDiscountAmount).toBe(1);
    expect(notifications[0].bestCurrentPrice).toBe(1);
  });

  it("rounds the total saving to a whole percent of the summed averages", () => {
    // Saves 1.00 + 0.30 of 2.00 + 2.50, which is 28.9%.
    const { summary } = buildWatchlistNotifications(
      [
        watched("milk", WatchType.percentage, 10),
        watched("bread", WatchType.absolute, 0.2),
      ],
      [loaded(milk), loaded(bread)],
      [],
      false,
    );

    expect(summary).toEqual({
      totalSavings: 1.3,
      totalSavingsPercentage: 29,
      itemCount: 2,
    });
  });

  it("leaves out a product whose drop is below the threshold or still loading", () => {
    const { notifications, summary } = buildWatchlistNotifications(
      [
        watched("bread", WatchType.percentage, 15),
        watched("milk", WatchType.percentage, 10),
      ],
      [loaded(bread), loaded(milk, true)],
      [],
      false,
    );

    expect(notifications).toEqual([]);
    expect(summary).toEqual({
      totalSavings: 0,
      totalSavingsPercentage: 0,
      itemCount: 0,
    });
  });

  it("counts only pinned chains when the user pinned stores", () => {
    const { notifications } = buildWatchlistNotifications(
      [watched("milk", WatchType.absolute, 0.4)],
      [loaded(milk)],
      ["konzum"],
      true,
    );

    expect(
      notifications[0].discountedStores.map((store) => store.discountAmount),
    ).toEqual([0.5]);
  });
});
