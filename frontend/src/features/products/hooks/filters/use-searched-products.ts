import { useMemo } from "react";

import { useSearchProductPages } from "@/lib/cijene-api";
import { useNearbyMatch } from "@/lib/cijene-api/nearby/use-nearby-match";
import type { ProductSort } from "@/lib/cijene-api/schemas";
import { hasLoadFailed } from "@/lib/load-state/has-load-failed";
import { searchNarrowing } from "@/features/products/utils/search-narrowing";
import { PRODUCT_SEARCH_LIMIT } from "@/constants/products";

interface ISearchedProductsOptions {
  sort: ProductSort;
  selectedCategories: string[];
  selectedBrands: string[];
}

/** The products the online search found, or a scanned barcode's product as this phone knows it. */
export default function useSearchedProducts(
  q: string,
  { sort, selectedCategories, selectedBrands }: ISearchedProductsOptions,
) {
  // Chains and places are filtered here, so their facet counts match the results; the backend caps a page at 100.
  const narrowing = searchNarrowing(selectedCategories, selectedBrands);
  const search = useSearchProductPages({
    q,
    limit: PRODUCT_SEARCH_LIMIT,
    sort,
    ...narrowing,
  });
  const { data: onlineData, fetchStatus, dataUpdatedAt, error } = search;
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

  return {
    ...search,
    data,
    allProducts,
    pageOf,
    nearbyMatch,
    isLoading: search.isLoading && !nearbyMatch,
    hasFailed: hasLoadFailed(search) && !nearbyMatch,
    /** No online answer for this very search is at hand */
    isMissing: !onlineData || search.isPlaceholderData,
  };
}
