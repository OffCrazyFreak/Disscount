import { useMemo } from "react";

import { useUser } from "@/context/user-context";
import { useWatchlistSuggestions } from "@/features/watchlist/hooks/use-watchlist-suggestions";
import { useBellQuery } from "@/lib/api/notifications/hooks";
import { useWatchedProducts } from "@/features/watchlist/hooks/use-watched-products";
import type { IWatchedItem } from "@/lib/watchlist/watchlist-types";
import { filterByFields } from "@/utils/format/generic";

export function useWatchlistData(query: string) {
  const {
    accountUser,
    isAuthenticated,
    canShowAccountData,
    isLoading: userLoading,
  } = useUser();
  const {
    watchlistLoading,
    isWatchlistLoaded,
    groupedWatchlistItems,
    pinnedStoreChainCodes,
    hasPinnedStores,
    productQueries,
  } = useWatchedProducts(isAuthenticated, accountUser?.pinnedStores);
  const bell = useBellQuery({ enabled: isAuthenticated });

  const hasWatchedProducts = groupedWatchlistItems.length > 0;

  const productsLoading = productQueries.some((query) => query.isLoading);

  const watchedItems: IWatchedItem[] = groupedWatchlistItems.map(
    ({ productApiId, watchlistItems }, index) => {
      const productQuery = productQueries[index];
      const isProductLoading = Boolean(productQuery?.isLoading);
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

  const { shoppingListItemsLoading, filteredSuggestionItems } =
    useWatchlistSuggestions({
      query,
      watchedProductApiIds,
      isAuthenticated,
    });

  return {
    canShowAccountData,
    userLoading,
    watchlistLoading,
    isWatchlistLoaded,
    hasWatchedProducts,
    shoppingListItemsLoading,
    pinnedStoreChainCodes,
    hasPinnedStores,
    productsLoading,
    pricesLoading: bell.isLoading,
    hasPrices: bell.data !== undefined,
    pricesUpdatedAt: bell.dataUpdatedAt,
    filteredItems,
    watchedItems,
    filteredSuggestionItems,
  };
}
