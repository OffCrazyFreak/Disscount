"use client";

import { useCallback, useMemo } from "react";
import { useSearchProductPages } from "@/lib/cijene-api";
import type { ProductSort } from "@/lib/cijene-api/schemas";
import { useOnNearPageEnd } from "@/hooks/scroll/use-on-near-page-end";
import type { IProductListItem } from "@/features/products/typings/product-list-price-types";
import {
  hasMatchOutsideLocations,
  productMatchesFilters,
} from "@/features/products/utils/product-filters";
import { PRODUCT_SEARCH_LIMIT } from "@/constants/products";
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

// 300 barcodes keep the place prices request's URL near 4 KB.
const PAGES_WITH_LOCATIONS = 3;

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

  // Unfiltered pages, filtered client-side, so facet counts match results; the backend caps a page at 100.
  const {
    data,
    isLoading,
    isPlaceholderData,
    error,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
    fetchNextPage,
  } = useSearchProductPages({ q, limit: PRODUCT_SEARCH_LIMIT, sort });

  const hasLocations = selectedLocations.length > 0;

  // A place filter prices every listed product in one request, so it sees only the first pages even if more loaded.
  const allProducts = useMemo(() => {
    const pages = data?.pages ?? [];

    return (
      hasLocations ? pages.slice(0, PAGES_WITH_LOCATIONS) : pages
    ).flatMap((page) => page.products);
  }, [data?.pages, hasLocations]);

  const isTruncated = hasNextPage;

  const chainProducts = useMemo(() => {
    if (allowedChains === null) return allProducts;

    return allProducts.filter((product) =>
      productMatchesFilters(
        product,
        allowedChains,
        EMPTY_SELECTION,
        EMPTY_SELECTION,
      ),
    );
  }, [allProducts, allowedChains]);

  const {
    items: pricedItems,
    isLoading: pricesLoading,
    error: pricesError,
    hasPartialError,
  } = useFilteredProductPrices({
    products: chainProducts,
    allowedChains,
    selectedLocations,
    selectedSourceCities,
  });

  const filteredItems = useMemo(() => {
    if (selectedCategories.length === 0 && selectedBrands.length === 0) {
      return pricedItems;
    }

    return pricedItems.filter(({ product }) =>
      productMatchesFilters(product, null, selectedCategories, selectedBrands),
    );
  }, [pricedItems, selectedBrands, selectedCategories]);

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

  const loadNextPage = useCallback(() => void fetchNextPage(), [fetchNextPage]);

  // Store prices for a place come in one request per loaded set, so pages stop at a size its URL can hold.
  const pageLimitReached =
    hasLocations && (data?.pages.length ?? 0) >= PAGES_WITH_LOCATIONS;

  useOnNearPageEnd(
    loadNextPage,
    hasNextPage &&
      !isFetchingNextPage &&
      !isPlaceholderData &&
      !pricesLoading &&
      !pageLimitReached &&
      visibleItems.length >= filteredItems.length,
    // Filters can leave a page too short to scroll; after a failed page only the reader's scroll asks again.
    !isFetchNextPageError,
  );

  const hasMatchesOutsideLocations = hasMatchOutsideLocations(allProducts, {
    selectedChains,
    selectedLocations,
    selectedCategories,
    selectedBrands,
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
    isRefreshing: isPlaceholderData,
    // A failed later page keeps the pages already shown.
    error: (data ? null : error) || pricesError,
    hasPartialPriceData: hasPartialError,
    hasMatchesOutsideLocations,
  };
}
