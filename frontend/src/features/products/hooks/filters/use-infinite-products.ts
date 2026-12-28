"use client";

import { useCallback, useMemo } from "react";
import type { ProductSort } from "@/lib/cijene-api/schemas";
import { useOnNearPageEnd } from "@/hooks/scroll/use-on-near-page-end";
import type { IProductListItem } from "@/features/products/typings/product-list-price-types";
import {
  hasMatchOutsideLocations,
  isSoldInChains,
} from "@/features/products/utils/product-filters";
import useNearbySearch from "@/features/products/hooks/filters/use-nearby-search";
import useSearchedProducts from "@/features/products/hooks/filters/use-searched-products";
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
  hasFailed: boolean;
  hasPartialPriceData: boolean;
  /** A location filter is set and the search has matches once it is dropped */
  hasMatchesOutsideLocations: boolean;
  /** The day of the prices while the results come from this phone, else null */
  nearbyDay: string | null;
}

const EMPTY_SELECTION: string[] = [];

// An old "no results" would read as the answer to the new search, so it counts as loading.
function isShowingPreviousEmptyResults(
  isPlaceholderData: boolean,
  itemCount: number,
) {
  return isPlaceholderData && itemCount === 0;
}

function townScope(
  locations: string[],
  cities: string[],
  selectedChains: string[],
) {
  return locations.length ? { cities, outsideChains: selectedChains } : {};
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

  const {
    allProducts,
    foundElsewhere,
    pageOf,
    nearbyMatch,
    isLoading,
    isMissing,
    fetchStatus,
    isPlaceholderData,
    isFetching,
    error,
    hasFailed: hasSearchFailed,
    hasNextPage,
    isFetchNextPageError,
    fetchNextPage,
  } = useSearchedProducts(q, {
    sort,
    selectedCategories,
    selectedBrands,
    allowedChains,
    ...townScope(selectedLocations, selectedSourceCities, selectedChains),
  });
  const chainProducts = useMemo(() => {
    if (allowedChains === null) return allProducts;

    return allProducts.filter((product) =>
      isSoldInChains(product, allowedChains),
    );
  }, [allProducts, allowedChains]);

  const {
    items: filteredItems,
    missingRead,
    isLoading: pricesLoading,
    isPricingPage,
    hasFailed: havePricesFailed,
    hasPartialError,
  } = useFilteredProductPrices({
    products: chainProducts,
    pageOf,
    allowedChains,
    selectedLocations,
    selectedSourceCities,
  });

  const nearby = useNearbySearch(
    q,
    {
      allowedChains,
      selectedBrands,
      selectedCategories,
      selectedLocations,
      selectedSourceCities,
      sort,
    },
    { fetchStatus, error, isMissing },
    missingRead,
  );

  // A match from this phone is whole, whatever the search before it still shows.
  const isTruncated = nearby.items
    ? nearby.isCapped
    : hasNextPage && !nearbyMatch;

  const batchKey = [
    q,
    sort,
    allowedChains?.join(",") ?? "*",
    selectedCategories.join(","),
    selectedBrands.join(","),
    selectedLocations.join(","),
    selectedSourceCities.join(","),
  ].join("\0");
  const items = nearby.items ?? filteredItems;
  const visibleItems = useRevealedItems(items, batchKey);

  // Not cancelling a refetch after a new rebuild, which would leave old pages under one new page.
  const loadNextPage = useCallback(
    () => void fetchNextPage({ cancelRefetch: false }),
    [fetchNextPage],
  );

  useOnNearPageEnd(
    loadNextPage,
    hasNextPage &&
      !nearby.items &&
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
    foundElsewhere,
    selectedChains,
    selectedLocations,
    isPriceDataPartial: hasPartialError,
  });

  const online = {
    total: filteredItems.length,
    isLoading:
      isLoading ||
      pricesLoading ||
      nearby.isLooking ||
      (!hasSearchFailed &&
        isShowingPreviousEmptyResults(isPlaceholderData, filteredItems.length)),
    isRefreshing: isPlaceholderData && !hasSearchFailed && !nearbyMatch,
    hasFailed: hasSearchFailed || havePricesFailed || nearby.error !== null,
    hasPartialPriceData: hasPartialError,
    hasMatchesOutsideLocations,
  };
  const fromPhone = {
    total: items.length,
    isLoading: false,
    isRefreshing: false,
    // The phone knows only some stores, so finding nothing there does not mean the product does not exist.
    hasFailed: items.length === 0,
    hasPartialPriceData: false,
    hasMatchesOutsideLocations: false,
  };

  return {
    visibleItems,
    isTruncated,
    ...(nearby.items ? fromPhone : online),
    nearbyDay: nearby.day,
  };
}
