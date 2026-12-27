import { useMemo, useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { shoppingListService } from "@/lib/api";
import type { ProductResponse } from "@/lib/cijene-api/schemas";
import { useUser } from "@/context/user-context";
import {
  findCheapestStoreFromProduct,
  getStorePricesFromProduct,
} from "@/utils/price/product-store-prices";
import { getAveragePrice } from "@/utils/price/product-price-utils";
import { catalogEans } from "@/features/shopping-lists/utils/catalog-items";
import {
  isNotLoaded,
  isSettledLookupError,
  itemPriceState,
  lookupPriceState,
  type ItemPriceState,
} from "@/features/shopping-lists/detail/utils/item-price-state";
import { useNearbyProducts } from "@/lib/cijene-api/nearby/use-nearby-products";
import {
  isAnyLookupMissing,
  productLookupQuery,
} from "@/features/shopping-lists/detail/utils/product-lookup-query";

/** The endpoint resolves the caller's access from the id, so owners and link visitors share this one read. */
export function useShoppingListData(listId: string) {
  const { accountUser } = useUser();

  const {
    data: shoppingList,
    isLoading,
    error,
    refetch,
    dataUpdatedAt: listUpdatedAt,
  } = shoppingListService.useGetShoppingListById(listId);

  const eans = useMemo(
    () => catalogEans(shoppingList?.items),
    [shoppingList?.items],
  );

  // Bought items show the prices saved with them, so only these EANs are worth a retry.
  const unboughtEans = new Set(
    shoppingList?.items
      .filter((item) => !item.isChecked)
      .map((item) => item.ean),
  );

  const [lastErrors, setLastErrors] = useState<
    Readonly<Record<string, ItemPriceState>>
  >({});

  const productLookups = useQueries({
    queries: eans.map(productLookupQuery),
    combine: (results) => {
      const lookups = results.map(
        (result, index) =>
          [
            eans[index],
            lookupPriceState(result, lastErrors[eans[index]]),
          ] as const,
      );
      const failedIndexes = results.flatMap((_, index) =>
        // A query that keeps its data after a failed background refetch still shows prices.
        results[index].data === undefined &&
        lookups[index][1] === "failed" &&
        unboughtEans.has(eans[index])
          ? [index]
          : [],
      );

      return {
        reads: results.map(({ data, fetchStatus, error, dataUpdatedAt }) => ({
          data,
          fetchStatus,
          error,
          dataUpdatedAt,
        })),
        lookupStates: lookups,
        /** Resolves true when every retried EAN loaded. */
        retryFailedPrices: async () => {
          const outcomes = await Promise.all(
            failedIndexes.map((index) => results[index].refetch()),
          );
          return outcomes.every((outcome) => outcome.isSuccess);
        },
        isRetryingPrices: failedIndexes.some(
          (index) => results[index].fetchStatus === "fetching",
        ),
        // A refetch resets a failed query to pending; the list must not ungroup or blank its totals for it.
        isPricesLoading: results.some(
          (result) => result.isLoading && result.errorUpdatedAt === 0,
        ),
      };
    },
  });
  const {
    reads,
    lookupStates,
    retryFailedPrices,
    isRetryingPrices,
    isPricesLoading: isFirstLoad,
  } = productLookups;

  const nearby = useNearbyProducts(eans, reads);
  // Paired with the requested EAN, because upstream may normalise the one it returns.
  const productsData = useMemo(
    () =>
      eans
        .map(
          (ean, index) =>
            [ean, nearby.products.get(ean) ?? reads[index]?.data] as const,
        )
        .filter((entry): entry is readonly [string, ProductResponse] => {
          return entry[1] !== undefined;
        }),
    [eans, reads, nearby],
  );

  // What is missing may still be saved on this phone, so nothing is called failed yet.
  const isPhoneLooking = nearby.isLooking && isAnyLookupMissing(reads);
  const isPricesLoading =
    (isFirstLoad && nearby.products.size === 0) ||
    (isPhoneLooking && productsData.length === 0);

  // Stored during render, React's pattern for keeping information from earlier renders.
  const newErrors = lookupStates.filter(
    ([ean, state]) => isSettledLookupError(state) && lastErrors[ean] !== state,
  );
  if (newErrors.length > 0) {
    setLastErrors({ ...lastErrors, ...Object.fromEntries(newErrors) });
  }

  const itemPrices = useMemo(() => {
    const productsByEan = new Map(productsData);
    const lookupStatesByEan = new Map(lookupStates);
    const nextCheapestStores: Record<string, string> = {};
    const nextAveragePrices: Record<string, number> = {};
    const nextStorePrices: Record<string, Record<string, number>> = {};
    const nextPriceStates: Record<string, ItemPriceState> = {};

    for (const item of shoppingList?.items ?? []) {
      // A plain item has no lookup, so it has no price state to report.
      if (!item.ean) continue;

      const product = productsByEan.get(item.ean);
      const itemStorePrices = product && getStorePricesFromProduct(product);
      nextPriceStates[item.id] = itemPriceState(
        item.isChecked,
        lookupStatesByEan.get(item.ean),
        itemStorePrices,
      );
      if (!product || !itemStorePrices) continue;

      const averagePrice = getAveragePrice(product);
      const cheapestStore = findCheapestStoreFromProduct(
        product,
        accountUser?.pinnedStores,
      );

      if (averagePrice !== null) {
        nextAveragePrices[item.id] = averagePrice;
      }

      if (Object.keys(itemStorePrices).length > 0) {
        nextStorePrices[item.id] = itemStorePrices;
      }

      if (cheapestStore) {
        nextCheapestStores[item.id] = cheapestStore;
      }
    }

    return {
      cheapestStores: nextCheapestStores,
      averagePrices: nextAveragePrices,
      storePrices: nextStorePrices,
      priceStates: nextPriceStates,
    };
  }, [
    productsData,
    lookupStates,
    shoppingList?.items,
    accountUser?.pinnedStores,
  ]);
  const { cheapestStores, averagePrices, storePrices, priceStates } =
    itemPrices;

  const unloadedItemIds = useMemo(() => {
    const loadedEans = new Set(productsData.map(([ean]) => ean));
    const unloadedEans = new Set(
      lookupStates
        .filter(([ean, state]) => isNotLoaded(state) && !loadedEans.has(ean))
        .map(([ean]) => ean),
    );
    const unloadedItems = (shoppingList?.items ?? []).filter(
      (item) => item.ean && unloadedEans.has(item.ean),
    );

    return new Set(unloadedItems.map((item) => item.id));
  }, [productsData, lookupStates, shoppingList?.items]);

  // Item id to aisle id, only where a checked label or sure guess places the product.
  const itemAisles = useMemo(() => {
    const aislesByEan = new Map(
      productsData.map(([ean, product]) => [ean, product.aisle_id] as const),
    );

    const placed: Record<string, string> = {};

    for (const item of shoppingList?.items ?? []) {
      const aisleId = item.ean ? aislesByEan.get(item.ean) : null;
      if (aisleId) placed[item.id] = aisleId;
    }

    return placed;
  }, [productsData, shoppingList?.items]);

  return {
    shoppingList,
    isLoading,
    error,
    refetch,
    listUpdatedAt,
    cheapestStores,
    averagePrices,
    storePrices,
    priceStates,
    unloadedItemIds,
    isPhoneLooking,
    itemAisles,
    nearbyPricesFrom: nearby.day,
    retryFailedPrices,
    isRetryingPrices,
    isPricesLoading,
  };
}
