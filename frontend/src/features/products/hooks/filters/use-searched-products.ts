import { useMemo } from "react";

import { useSearchProductPages } from "@/lib/cijene-api";
import { useNearbyMatch } from "@/lib/cijene-api/nearby/use-nearby-match";
import type { ProductSort } from "@/lib/cijene-api/schemas";
import { hasLoadFailed } from "@/lib/load-state/has-load-failed";
import { searchNarrowing } from "@/lib/cijene-api/utils/search-narrowing";
import { PRODUCT_SEARCH_LIMIT } from "@/constants/products";

interface ISearchedProductsOptions {
  sort: ProductSort;
  selectedCategories: string[];
  selectedBrands: string[];
  allowedChains?: string[] | null;
  cities?: string[];
  outsideChains?: string[];
}

function chainScope(chains?: string[] | null) {
  return chains?.length
    ? {
        chains: chains
          .map((chain) => chain.toLowerCase())
          .sort()
          .join(","),
      }
    : {};
}

/** The products the online search found, or a scanned barcode's product as this phone knows it. */
export default function useSearchedProducts(
  q: string,
  {
    sort,
    selectedCategories,
    selectedBrands,
    allowedChains,
    cities,
    outsideChains,
  }: ISearchedProductsOptions,
) {
  // The backend needs the same scope as the cards before it cuts a page ordered by price.
  const byPrice =
    sort === "price_asc" || sort === "price_desc" || sort === "unit_price";
  const narrowing = searchNarrowing(selectedCategories, selectedBrands);
  const search = useSearchProductPages({
    q,
    limit: PRODUCT_SEARCH_LIMIT,
    sort,
    ...(byPrice ? chainScope(allowedChains) : {}),
    ...(byPrice && cities?.length
      ? {
          city: [
            ...new Set(cities.map((city) => city.trim()).filter(Boolean)),
          ].sort(),
        }
      : {}),
    ...narrowing,
  });
  const { data: onlineData, fetchStatus, dataUpdatedAt, error } = search;
  const checkOtherTowns =
    byPrice &&
    outsideChains !== undefined &&
    !search.isPlaceholderData &&
    !error &&
    onlineData?.pages[0]?.products.length === 0;
  const elsewhere = useSearchProductPages({
    q: checkOtherTowns ? q : "",
    limit: 1,
    sort: "best",
    ...chainScope(outsideChains),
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
    foundElsewhere:
      checkOtherTowns &&
      !elsewhere.isPlaceholderData &&
      !!elsewhere.data?.pages[0]?.products.length,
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
