"use client";

import { useMemo } from "react";
import cijeneService from "@/lib/cijene-api";
import { useUser } from "@/context/user-context";
import type { StorePrice } from "@/lib/cijene-api/schemas";
import {
  compareProductChains,
  type ProductChainSortMode,
} from "@/features/products/utils/product-chain-sort";
import { getNearbyPriceDate } from "@/utils/price/product-price-utils";
import { useDistanceSort } from "@/hooks/geo/use-distance-sort";

// One array for every render, so the distance memo is not rebuilt each time.
const NO_PRICES: StorePrice[] = [];

export function useProductDetail(ean: string) {
  const { accountUser } = useUser();
  const {
    data: product,
    isLoading: productLoading,
    status: productStatus,
    fetchStatus: productFetchStatus,
  } = cijeneService.useGetProductByEan({ ean });

  // A paused retry after an error stays an error, so only a first load counts as offline.
  const productOffline =
    productStatus === "pending" && productFetchStatus === "paused";

  const {
    data: pricesData,
    isLoading: pricesLoading,
    error: pricesError,
    dataUpdatedAt: pricesUpdatedAt,
    fetchStatus: pricesFetchStatus,
  } = cijeneService.useGetPrices({ eans: ean });

  // A paused query reports neither loading nor an error, which would read as a chain with no stores.
  const pricesOffline = !pricesData && pricesFetchStatus === "paused";

  const pricesByChain = useMemo(() => {
    const grouped: Record<string, StorePrice[]> = {};

    for (const price of pricesData?.store_prices ?? []) {
      grouped[price.chain] = [...(grouped[price.chain] ?? []), price];
    }

    return grouped;
  }, [pricesData]);

  // Prices still loading count as locating; failed prices locate nothing.
  const distance = useDistanceSort<ProductChainSortMode>("stores", "stores", {
    pricedStores: pricesData?.store_prices ?? (pricesError ? NO_PRICES : null),
  });
  const { sortMode, distanceByChain } = distance;

  const pinnedStoreIds =
    accountUser?.pinnedStores?.map((store) => store.storeApiId) ?? [];

  // Copy first: product.chains is the cached array, and sort mutates.
  const sortedChains = [...(product?.chains ?? [])].sort((a, b) =>
    compareProductChains(a, b, pinnedStoreIds, sortMode, distanceByChain),
  );

  return {
    product,
    productLoading,
    productOffline,
    pricesByChain,
    pricesLoading,
    pricesError,
    pricesOffline,
    pricesUpdatedAt,
    nearbyPricesFrom:
      (product && getNearbyPriceDate([product])) ??
      (pricesData?.nearby ? pricesData.store_prices[0].price_date : null),
    sortedChains,
    sortBy: distance.chosen,
    setSortBy: distance.choose,
    distanceState: distance.state,
    distanceOrigin: distance.origin,
    distanceTowns: distance.towns,
    sortFromTown: distance.chooseTown,
    shownNearestStores: distance.shownNearestStores,
  };
}
