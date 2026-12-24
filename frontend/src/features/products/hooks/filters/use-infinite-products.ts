"use client";

import { useCallback, useMemo } from "react";
import { useSearchProductPages } from "@/lib/cijene-api";
import type { ProductSort } from "@/lib/cijene-api/schemas";
import { useOnNearPageEnd } from "@/hooks/scroll/use-on-near-page-end";
import type { IProductListItem } from "@/features/products/typings/product-list-price-types";
import {
  hasMatchOutsideLocations,
  isSoldInChains,
} from "@/features/products/utils/product-filters";
import { searchNarrowing } from "@/features/products/utils/search-narrowing";
import { PRODUCT_SEARCH_LIMIT } from "@/constants/products";
import { useNearbyMatch } from "@/lib/cijene-api/nearby/use-nearby-match";
import useFilteredProductPrices from "@/features/products/hooks/filters/use-filtered-product-prices";
import { useRevealedItems } from "@/hooks/scroll/use-revealed-items";

interface IUseInfiniteProductsOptions {
  /** Resolved chain+location filter (null = unfiltered, empty = no overlap) */
  allowedChains?: string[] | null;
  /** The chain filter alone, before the location narrows it */
  selectedChains?: string[];
  selectedCategories?: string[];
  selectedBrands?: string[];
  selectedLocations?: string[];
  selectedSourceCities?: string[];
  sort?: ProductSort;
}

interface IUseInfiniteProductsResult {
  visibleItems: IProductListItem[];
  total: number;
  /** More matches wait on the next page, which loads as the list end comes near */
  isTruncated: boolean;
  isLoading: boolean;
  /** The previous search's results are shown while the new one loads */
  isRefreshing: boolean;
  error: unknown;
  hasPartialPriceData: boolean;
  /** A location filter is set and the search has matches once it is dropped */
  hasMatchesOutsideLocations: boolean;
}

const EMPTY_SELECTION: string[] = [];

// An old "no results" would read as the answer to the new search, so it counts as loading.
function isShowingPreviousEmptyResults(
  isPlaceholderData: boolean,
  itemCount: number,
) {
  return isPlaceholderData && itemCount === 0;
}

export default function useInfiniteProducts(
  q: string,
  options?: IUseInfiniteProductsOptions,
): IUseInfiniteProductsResult {
  const {
    allowedChains = null,
    selectedChains = EMPTY_SELECTION,
    selectedCategories = EMPTY_SELECTION,
    selectedBrands = EMPTY_SELECTION,
    selectedLocations = EMPTY_SELECTION,
    selectedSourceCities = EMPTY_SELECTION,
    sort = "best",
  } = options ?? {};

  // Chains and places are filtered here, so their facet counts match the results; the backend caps a page at 100.
  const narrowing = searchNarrowing(selectedCategories, selectedBrands);
  const {
    data: onlineData,
    isLoading: isOnlineLoading,
    fetchStatus,
    dataUpdatedAt,
    isPlaceholderData,
    isFetching,
    error,
    hasNextPage,
    isFetchNextPageError,
    fetchNextPage,
  } = useSearchProductPages({
    q,
    limit: PRODUCT_SEARCH_LIMIT,
    sort,
    ...narrowing,
  });
  const nearbyMatch = useNearbyMatch(
    { q, ...narrowing },
    {
      products: onlineData?.pages[0]?.products,
      fetchStatus,
      error,
      dataUpdatedAt,
    },
  );
  const data = useMemo(
    () => (nearbyMatch ? { pages: [{ products: [nearbyMatch] }] } : onlineData),
    [nearbyMatch, onlineData],
  );
  const isLoading = isOnlineLoading && !nearbyMatch;

  const allProducts = useMemo(
    () => data?.pages.flatMap((page) => page.products) ?? [],
    [data?.pages],
  );

  // Prices go per search page, so filtering out some products never moves the rest between requests.
  const pageOf = useMemo(
    () =>
      new Map(
        (data?.pages ?? []).flatMap((page, index) =>
          page.products.map((product) => [product.ean, index] as const),
        ),
      ),
    [data?.pages],
  );

  // A match from this phone is whole, whatever the search before it still shows.
  const isTruncated = hasNextPage && !nearbyMatch;

  const chainProducts = useMemo(() => {
    if (allowedChains === null) return allProducts;

    return allProducts.filter((product) =>
      isSoldInChains(product, allowedChains),
    );
  }, [allProducts, allowedChains]);

  const {
    items: filteredItems,
    isLoading: pricesLoading,
    isPricingPage,
    error: pricesError,
    hasPartialError,
  } = useFilteredProductPrices({
    products: chainProducts,
    pageOf,
    allowedChains,
    selectedLocations,
    selectedSourceCities,
  });

  const batchKey = [
    q,
    sort,
    allowedChains?.join(",") ?? "*",
    selectedCategories.join(","),
    selectedBrands.join(","),
    selectedLocations.join(","),
    selectedSourceCities.join(","),
  ].join("\0");
  const visibleItems = useRevealedItems(filteredItems, batchKey);

  // Not cancelling a refetch after a new rebuild, which would leave old pages under one new page.
  const loadNextPage = useCallback(
    () => void fetchNextPage({ cancelRefetch: false }),
    [fetchNextPage],
  );

  useOnNearPageEnd(
    loadNextPage,
    hasNextPage &&
      // Any fetch, so the check runs again once a refetch after a new rebuild settles.
      !isFetching &&
      !isPlaceholderData &&
      // A page still being priced for a place shows none of its rows yet, which would look like the list's end.
      !isPricingPage &&
      visibleItems.length >= filteredItems.length,
    // Filters can leave a page too short to scroll; after a failed page only the reader's scroll asks again.
    !isFetchNextPageError,
  );

  const hasMatchesOutsideLocations = hasMatchOutsideLocations(allProducts, {
    selectedChains,
    selectedLocations,
    isPriceDataPartial: hasPartialError,
  });

  return {
    visibleItems,
    total: filteredItems.length,
    isTruncated,
    isLoading:
      isLoading ||
      pricesLoading ||
      isShowingPreviousEmptyResults(isPlaceholderData, filteredItems.length),
    isRefreshing: isPlaceholderData && !nearbyMatch,
    // A failed later page keeps the pages already shown.
    error: (data ? null : error) || pricesError,
    hasPartialPriceData: hasPartialError,
    hasMatchesOutsideLocations,
  };
}
