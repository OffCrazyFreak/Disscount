import { savedPercent } from "@/lib/notifications/group-by-shop";
import type { IWatchedItem } from "@/lib/watchlist/watchlist-types";
import { byDesc, chainComparators } from "@/utils/search/rank";

function savedOn({ price }: IWatchedItem): number {
  if (!price || price.usualCents === null || price.bestAvgCents === null) {
    return Number.NEGATIVE_INFINITY;
  }

  return savedPercent(price.usualCents, price.bestAvgCents);
}

function compareSaved(a: IWatchedItem, b: IWatchedItem): number {
  const [left, right] = [savedOn(a), savedOn(b)];

  // Two unknown savings are equal; subtracting infinities would give NaN and an unstable order.
  return left === right ? 0 : right - left;
}

/** Products on offer first, then the biggest saving against the usual price; without a usual price last. */
export function sortWatchedItems(items: IWatchedItem[]): IWatchedItem[] {
  return [...items].sort(
    chainComparators<IWatchedItem>(
      byDesc((item) => (item.offer ? 1 : 0)),
      compareSaved,
    ),
  );
}
