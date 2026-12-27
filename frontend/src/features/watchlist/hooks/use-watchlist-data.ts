import { useMemo } from "react";

import { useUser } from "@/context/user-context";
import { useWatchlistSuggestions } from "@/features/watchlist/hooks/use-watchlist-suggestions";
import { useBellQuery } from "@/lib/api/notifications/hooks";
import { useWatchedProducts } from "@/features/watchlist/hooks/use-watched-products";
import { hasLoadFailed } from "@/lib/load-state/has-load-failed";
import { hasProductFailed } from "@/features/watchlist/utils/has-product-failed";
import type { IWatchedItem } from "@/lib/watchlist/watchlist-types";
import { filterByFields } from "@/utils/format/generic";

export function useWatchlistData(query: string) {
  const {
    accountUser,
    isAuthenticated,
    hasRememberedAccount,
    hasUnverifiedAccount,
  } = useUser();
  const {
    watchlistQuery,
    groupedWatchlistItems,
    pinnedStoreChainCodes,
    hasPinnedStores,
    productQueries,
  } = useWatchedProducts(isAuthenticated, accountUser?.pinnedStores);
  const bell = useBellQuery({ enabled: isAuthenticated });

  const hasWatchedProducts = groupedWatchlistItems.length > 0;

  // Nothing is asked for until the session is checked, so what is not saved is still on its way.
  function isOnItsWay(query: { isLoading: boolean; data: unknown }) {
    return (
      query.isLoading || (hasRememberedAccount && query.data === undefined)
    );
  }

  const productsLoading = productQueries.some(isOnItsWay);

  const watchedItems: IWatchedItem[] = groupedWatchlistItems.map(
    ({ productApiId, watchlistItems }, index) => {
      const productQuery = productQueries[index];
      const isProductLoading = !!productQuery && isOnItsWay(productQuery);
      const product = isProductLoading ? undefined : productQuery?.data;
      const queryError = productQuery?.error;

      return {
        productApiId,
        watchlistItems,
        product,
        productName: product?.name || "",
        brand: product?.brand || "",
        price: bell.data?.watchedPrices.find(
          (price) => price.productApiId === productApiId,
        ),
        offer: bell.data?.priceDrops.find((drop) =>
          drop.productApiIds.includes(productApiId),
        ),
        isLoading: isProductLoading,
        // A failed background refetch keeps the cached product on screen.
        error: !product && queryError instanceof Error ? queryError : null,
        hasFailed: hasProductFailed(productQuery, hasUnverifiedAccount),
      };
    },
  );

  const filteredItems = filterByFields(watchedItems, query, [
    "productName",
    "brand",
  ]);

  const watchedProductApiIds = useMemo(() => {
    return new Set(groupedWatchlistItems.map((item) => item.productApiId));
  }, [groupedWatchlistItems]);

  const {
    shoppingListItemsLoading,
    filteredSuggestionItems,
    haveSuggestionsFailed,
  } = useWatchlistSuggestions({
    query,
    watchedProductApiIds,
    isAuthenticated,
    hasUnverifiedAccount,
  });

  return {
    watchlistQuery,
    hasWatchedProducts,
    shoppingListItemsLoading,
    pinnedStoreChainCodes,
    hasPinnedStores,
    productsLoading,
    pricesLoading: isOnItsWay(bell),
    hasPrices: bell.data !== undefined,
    haveSomeFailed:
      hasLoadFailed(bell) ||
      (hasUnverifiedAccount && bell.data === undefined) ||
      watchedItems.some((item) => item.hasFailed),
    pricesUpdatedAt: bell.dataUpdatedAt,
    filteredItems,
    watchedItems,
    filteredSuggestionItems,
    haveSuggestionsFailed,
  };
}
