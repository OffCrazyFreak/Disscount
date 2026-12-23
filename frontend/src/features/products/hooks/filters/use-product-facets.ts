"use client";

import { useMemo } from "react";
import { useLocale } from "next-intl";
import {
  useListChains,
  useSearchFacets,
  useSearchProductPages,
} from "@/lib/cijene-api";
import type { AisleOption } from "@/lib/cijene-api/schemas";
import { brandKey } from "@/features/products/utils/brand-key";
import { searchNarrowing } from "@/features/products/utils/search-narrowing";
import useSortParam from "@/features/products/hooks/filters/use-sort-param";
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
  /** The options as aisles with their types, for the one facet that folds */
  aisles?: AisleOption[];
}

export interface IProductFacetSelects {
  chains: IFacetSelect;
  locations: IFacetSelect;
  categories: IFacetSelect;
  brands: IFacetSelect;
}

// The filters share no chain, which an empty list would tell the backend as "every chain".
const NO_CHAIN = "none";

/** Selected values stay visible/removable even when no longer in the options */
function toFacetSelect(
  facetOptions: IFacetOption[] | null,
  fallbackValues: string[],
  selectedRaw: string[],
  keyOf?: (value: string) => string,
): IFacetSelect {
  const values = facetOptions
    ? facetOptions.map((option) => option.value)
    : fallbackValues;

  const selected = canonicalizeSelection(selectedRaw, values, keyOf);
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

/** Categories and brands count every match on the backend; chains and places count the results loaded so far. */
export default function useProductFacets(
  query: string,
  filters: IUseProductFiltersResult,
): IProductFacetSelects {
  const { data: chainsData } = useListChains();
  const { data: locations } = useAllLocations();

  const locale = useLocale();
  const [sort] = useSortParam();
  const narrowing = searchNarrowing(
    filters.selectedCategories,
    filters.selectedBrands,
  );
  const { data: searchFacets } = useSearchFacets({
    q: query.trim(),
    chains: filters.allowedChains
      ? [...filters.allowedChains].sort().join(",") || NO_CHAIN
      : undefined,
    ...narrowing,
    locale,
  });

  // Same pages as the results list, so both derive from one cache entry.
  const { data: pagesData } = useSearchProductPages({
    q: query,
    limit: PRODUCT_SEARCH_LIMIT,
    sort,
    ...narrowing,
  });
  const facetData = useMemo(
    () =>
      pagesData && {
        products: pagesData.pages.flatMap((page) => page.products),
      },
    [pagesData],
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
            },
            chainUniverse,
          )
        : null;

    const counted = query ? searchFacets : undefined;
    const aisles = counted?.aisles ?? [];
    const brands = counted?.brands
      .map(({ name, count }) => ({ value: name, count }))
      .sort((a, b) => compareHr(a.value, b.value));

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
      categories: {
        ...toFacetSelect(
          counted ? aisles.flatMap((aisle) => [aisle, ...aisle.types]) : null,
          [],
          filters.selectedCategories,
        ),
        aisles,
      },
      brands: toFacetSelect(
        brands ?? null,
        [],
        filters.selectedBrands,
        brandKey,
      ),
    };
  }, [
    query,
    facetData,
    searchFacets,
    locations,
    chainsData,
    filters.selectedChains,
    filters.selectedLocations,
    filters.selectedCategories,
    filters.selectedBrands,
  ]);
}
