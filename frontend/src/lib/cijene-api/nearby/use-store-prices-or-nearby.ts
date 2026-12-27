import { useMemo } from "react";

import useIsIdleReached from "@/hooks/runtime/use-is-idle-reached";
import { useStoreDirectory } from "@/lib/api/store-directory";
import { toNearbyStorePrices } from "@/lib/cijene-api/nearby/nearby-shapes";
import { nearbyOf, useNearby } from "@/lib/cijene-api/nearby/use-nearby";
import cijeneService from "@/lib/cijene-api";
import type { StorePrice } from "@/lib/cijene-api/schemas";

function newestDay(prices: StorePrice[]): string | null {
  return prices.reduce<string | null>(
    (newest, { price_date }) =>
      newest === null || price_date > newest ? price_date : newest,
    null,
  );
}

function storeOf({ chain, store }: StorePrice): string {
  return `${chain} ${store.code}`;
}

/** The saved copy keeps only some stores, so the phone's files add the missing ones and replace the older. */
function combine(online: StorePrice[], nearby: StorePrice[]) {
  const onlineByStore = new Map(online.map((price) => [storeOf(price), price]));
  const added = nearby.filter((price) => {
    const known = onlineByStore.get(storeOf(price));

    return !known || known.price_date < price.price_date;
  });
  const replaced = new Set(added.map(storeOf));

  return {
    prices: [
      ...online.filter((price) => !replaced.has(storeOf(price))),
      ...added,
    ],
    nearbyDay: newestDay(added),
  };
}

/** A product's price in every store, with what the files on this phone know while the internet cannot answer. */
export function useStorePricesOrNearby(
  ean: string,
  { isNeededNow }: { isNeededNow: boolean },
) {
  // Thousands of rows that stay folded until a chain is opened, so the page draws first.
  const isPageDrawn = useIsIdleReached();
  const isEnabled = isPageDrawn || isNeededNow;
  const online = cijeneService.useGetPrices(ean, { enabled: isEnabled });
  const isWaiting =
    online.isLoading || (!isEnabled && online.data === undefined);
  const onlinePrices = online.data?.store_prices;
  const { data: directory } = useStoreDirectory({ enabled: false });
  const { found: nearby, isLooking } = useNearby(
    [ean],
    [{ ...online, day: onlinePrices ? newestDay(onlinePrices) : null }],
  );
  const found = nearbyOf(nearby, ean);

  const combined = useMemo(
    () =>
      found && directory
        ? combine(
            onlinePrices ?? [],
            toNearbyStorePrices(ean, found, directory.stores),
          )
        : null,
    [ean, found, directory, onlinePrices],
  );
  const hasNearby = combined !== null && combined.nearbyDay !== null;

  return {
    ...online,
    prices: hasNearby ? combined.prices : onlinePrices,
    isLoading: (isWaiting || (isLooking && !online.data)) && !hasNearby,
    // A failed refresh keeps the prices already shown.
    error: hasNearby || onlinePrices ? null : online.error,
    nearbyDay: combined?.nearbyDay ?? null,
  };
}
