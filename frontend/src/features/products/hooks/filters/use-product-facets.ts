"use client";

import { useMemo } from "react";
import { useListChains, useSearchProductPages } from "@/lib/cijene-api";
import useSortParam from "@/features/products/hooks/filters/use-sort-param";
import { loadedSearchProducts } from "@/features/products/utils/loaded-search-products";
import { useAllLocations } from "@/lib/cijene-api/hooks";
import { getChainLabel } from "@/utils/format/labels";
import { compareHr } from "@/utils/format/strings";
import {
  canonicalizeSelection,
  normalizeChainCode,
} from "@/features/products/utils/product-filters";
import { PRODUCT_SEARCH_LIMIT } from "@/constants/products";
import {
  computeProductFacets,
  type IFacetOption,
} from "@/features/products/utils/product-facets";
import type { IUseProductFiltersResult } from "@/features/products/hooks/filters/use-product-filters";

export interface IFacetSelect {
  options: string[];
  selected: string[];
  counts?: Record<string, number>;
  disabled: boolean;
}

export interface IProductFacetSelects {
  chains: IFacetSelect;
  locations: IFacetSelect;
  categories: IFacetSelect;
  brands: IFacetSelect;
}

/** Selected values stay visible/removable even when no longer in the options */
function toFacetSelect(
  facetOptions: IFacetOption[] | null,
  fallbackValues: string[],
  selectedRaw: string[],
): IFacetSelect {
  const values = facetOptions
    ? facetOptions.map((option) => option.value)
    : fallbackValues;

  const selected = canonicalizeSelection(selectedRaw, values);
  const known = new Set(values);
  const missing = selected.filter((value) => !known.has(value));
  const options = [...values, ...missing];

  // A selected value that fell out of the universe still shows a (0) count.
  const counts = facetOptions
    ? Object.fromEntries([
        ...facetOptions.map((o): [string, number] => [o.value, o.count]),
        ...missing.map((value): [string, number] => [value, 0]),
      ])
    : undefined;

  return {
    options,
    selected,
    counts,
    disabled: options.length === 0 && selected.length === 0,
  };
}

/** With a query, options facet the unfiltered results; without one, the full lists apply. */
export default function useProductFacets(
  query: string,
  filters: IUseProductFiltersResult,
): IProductFacetSelects {
  const { data: chainsData } = useListChains();
  const { data: locations } = useAllLocations();

  const [sort] = useSortParam();

  // Same pages as the results list, so both derive from one cache entry.
  const { data: pagesData } = useSearchProductPages({
    q: query,
    limit: PRODUCT_SEARCH_LIMIT,
    sort,
  });
  const hasLocations = filters.selectedLocations.length > 0;
  const facetData = useMemo(
    () =>
      pagesData && {
        products: loadedSearchProducts(pagesData.pages, hasLocations),
      },
    [pagesData, hasLocations],
  );

  return useMemo(() => {
    const chainUniverse = (chainsData?.chains ?? []).map(normalizeChainCode);

    const facets =
      query && facetData
        ? computeProductFacets(
            facetData.products,
            locations ?? [],
            {
              chains: filters.selectedChains,
              locations: filters.selectedLocations,
              categories: filters.selectedCategories,
              brands: filters.selectedBrands,
            },
            chainUniverse,
          )
        : null;

    const allLocations = [...(locations ?? [])].sort((a, b) =>
      compareHr(a.name, b.name),
    );

    const chains = toFacetSelect(
      facets?.chains ?? null,
      chainUniverse,
      filters.selectedChains,
    );
    chains.options = [...chains.options].sort((a, b) =>
      compareHr(getChainLabel(a), getChainLabel(b)),
    );

    return {
      chains,
      locations: toFacetSelect(
        facets?.locations ?? null,
        allLocations.map((location) => location.name),
        filters.selectedLocations,
      ),
      categories: toFacetSelect(
        facets?.categories ?? null,
        [],
        filters.selectedCategories,
      ),
      brands: toFacetSelect(facets?.brands ?? null, [], filters.selectedBrands),
    };
  }, [
    query,
    facetData,
    locations,
    chainsData,
    filters.selectedChains,
    filters.selectedLocations,
    filters.selectedCategories,
    filters.selectedBrands,
  ]);
}
