"use client";

import { useMemo } from "react";
import { useQueries } from "@tanstack/react-query";
import {
  catalogEans,
  itemsToCompare,
} from "@/features/shopping-lists/utils/catalog-items";
import {
  isAnyLookupMissing,
  productLookupQuery,
} from "@/features/shopping-lists/detail/utils/product-lookup-query";
import { useNearbyProducts } from "@/lib/cijene-api/nearby/use-nearby-products";
import { buildChainAggregates } from "@/features/shopping-lists/detail/utils/stores/store-chain-aggregate";
import { ShoppingListDto } from "@/lib/api/types";
import { ProductResponse } from "@/lib/cijene-api/schemas";

export function useListChainAggregates(shoppingList: ShoppingListDto) {
  const activeItems = useMemo(
    () => itemsToCompare(shoppingList.items),
    [shoppingList.items],
  );

  const eans = useMemo(
    () => catalogEans(shoppingList.items),
    [shoppingList.items],
  );

  // combine is memoised by TanStack, so reads keeps a stable identity between renders.
  const { reads, isFirstLoad } = useQueries({
    queries: eans.map((ean) => ({
      ...productLookupQuery(ean),
      enabled: Boolean(ean),
    })),
    combine: (results) => ({
      reads: results.map(({ data, fetchStatus, error, dataUpdatedAt }) => ({
        data,
        fetchStatus,
        error,
        dataUpdatedAt,
      })),
      // Matches the rows: a refetch after a failure is not a first load.
      isFirstLoad: results.some(
        (result) => result.isLoading && result.errorUpdatedAt === 0,
      ),
    }),
  });

  const {
    products: nearby,
    day: nearbyDay,
    isLooking,
  } = useNearbyProducts(eans, reads);
  const productsData = useMemo(
    () =>
      eans
        .map((ean, index) => nearby.get(ean) ?? reads[index]?.data)
        .filter((data): data is ProductResponse => data !== undefined),
    [eans, reads, nearby],
  );
  const isPhoneLooking = isLooking && isAnyLookupMissing(reads);
  const productsLoading = (isFirstLoad || isPhoneLooking) && nearby.size === 0;

  const allChains = useMemo(
    () => buildChainAggregates(productsData, activeItems),
    [productsData, activeItems],
  );

  return { activeItems, productsData, productsLoading, allChains, nearbyDay };
}
