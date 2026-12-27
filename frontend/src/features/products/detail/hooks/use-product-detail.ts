"use client";

import { useMemo, useState } from "react";
import { useProductOrNearby } from "@/lib/cijene-api/nearby/use-product-or-nearby";
import { useStorePricesOrNearby } from "@/lib/cijene-api/nearby/use-store-prices-or-nearby";
import { useUser } from "@/context/user-context";
import type { StorePrice } from "@/lib/cijene-api/schemas";
import {
  compareProductChains,
  type ProductChainSortMode,
} from "@/features/products/utils/prices/product-chain-sort";
import { useDistanceSort } from "@/hooks/geo/use-distance-sort";

// One array for every render, so the distance memo is not rebuilt each time.
const NO_PRICES: StorePrice[] = [];

export function useProductDetail(ean: string) {
  const { accountUser } = useUser();
  const [areStoresNeeded, setAreStoresNeeded] = useState(false);
  const {
    data: product,
    isLoading: productLoading,
    status: productStatus,
    fetchStatus: productFetchStatus,
    dataUpdatedAt: productUpdatedAt,
    nearbyDay: productNearbyDay,
  } = useProductOrNearby(ean);

  // A paused retry after an error stays an error, so only a first load counts as offline.
  const productOffline =
    !product && productStatus === "pending" && productFetchStatus === "paused";

  const {
    prices,
    isLoading: pricesLoading,
    error: pricesError,
    dataUpdatedAt: pricesUpdatedAt,
    fetchStatus: pricesFetchStatus,
    nearbyDay: pricesNearbyDay,
  } = useStorePricesOrNearby(ean, { isNeededNow: areStoresNeeded });

  // A paused query reports neither loading nor an error, which would read as a chain with no stores.
  const pricesOffline = !prices && pricesFetchStatus === "paused";

  const pricesByChain = useMemo(() => {
    const grouped: Record<string, StorePrice[]> = {};

    for (const price of prices ?? []) {
      (grouped[price.chain] ??= []).push(price);
    }

    return grouped;
  }, [prices]);

  // Prices still loading count as locating; failed prices locate nothing.
  const distance = useDistanceSort<ProductChainSortMode>("stores", "stores", {
    pricedStores: prices ?? (pricesError ? NO_PRICES : null),
  });
  const { sortMode, distanceByChain } = distance;

  const pinnedStoreIds =
    accountUser?.pinnedStores?.map((store) => store.storeApiId) ?? [];

  // Copy first: product.chains is the cached array, and sort mutates.
  const sortedChains = [...(product?.chains ?? [])].sort((a, b) =>
    compareProductChains(a, b, pinnedStoreIds, sortMode, distanceByChain),
  );

  function chooseSort(mode: ProductChainSortMode) {
    if (mode === "distance") setAreStoresNeeded(true);
    distance.choose(mode);
  }

  return {
    product,
    productLoading,
    productOffline,
    pricesByChain,
    pricesLoading,
    pricesError,
    pricesOffline,
    // The chain summaries come with the product, so its time stands until the stores arrive.
    pricesUpdatedAt: pricesUpdatedAt || productUpdatedAt,
    nearbyPricesFrom: productNearbyDay ?? pricesNearbyDay,
    sortedChains,
    sortBy: distance.chosen,
    setSortBy: chooseSort,
    loadStores: () => setAreStoresNeeded(true),
    distanceState: distance.state,
    distanceOrigin: distance.origin,
    distanceTowns: distance.towns,
    sortFromTown: distance.chooseTown,
    shownNearestStores: distance.shownNearestStores,
  };
}
