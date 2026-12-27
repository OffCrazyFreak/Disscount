"use client";

import { useMemo } from "react";
import { useSearchParams } from "next/navigation";
import { useAllLocations } from "@/lib/cijene-api/hooks";
import { isAisleId } from "@/lib/aisles/aisle-order";
import { aisleOfValue } from "@/lib/cijene-api/utils/category-values";
import { readListParam } from "@/utils/format/generic";
import { normalizeForSearch } from "@/utils/format/strings";
import {
  canonicalizeSelection,
  normalizeChainCode,
} from "@/features/products/utils/product-filters";
import { resolveAllowedChains } from "@/features/products/utils/allowed-chains";
import useFilterParams, {
  type IFilterParamsResult,
} from "@/features/products/hooks/filters/use-filter-params";
import useSeedPreferredFilters from "@/features/products/hooks/filters/use-seed-preferred-filters";

export type { ProductFilterKey } from "@/features/products/hooks/filters/use-filter-params";

export interface IUseProductFiltersResult extends IFilterParamsResult {
  selectedChains: string[];
  selectedLocations: string[];
  /** Raw upstream city values represented by the selected locations */
  selectedSourceCities: string[];
  selectedCategories: string[];
  selectedBrands: string[];
  activeFilterCount: number;
  /** Chain codes results may appear in (null = unfiltered, [] = no overlap) */
  allowedChains: string[] | null;
  /** False only while a location filter is set and stores are still loading */
  locationsReady: boolean;
  /** A location filter is set but the stores did not load */
  haveLocationsFailed: boolean;
}

interface IUseProductFiltersOptions {
  /** Off for a second reader on the same route, so the two cannot both seed */
  seedPreferred?: boolean;
}

/** URL-backed so filters stay shareable and back/forward-safe. */
export default function useProductFilters({
  seedPreferred = true,
}: IUseProductFiltersOptions = {}): IUseProductFiltersResult {
  const searchParams = useSearchParams();
  const {
    data: locations,
    isLoading: locationsLoading,
    hasFailed: isStoreListMissing,
  } = useAllLocations();
  const filterParams = useFilterParams();

  useSeedPreferredFilters(seedPreferred);

  // Only these two split on commas, so old shared links still resolve.
  const selectedChains = useMemo(
    () => [
      ...new Set(
        readListParam(searchParams, "chain", { legacyCsv: true }).map(
          normalizeChainCode,
        ),
      ),
    ],
    [searchParams],
  );

  const selectedLocations = useMemo(
    () =>
      canonicalizeSelection(
        readListParam(searchParams, "location", { legacyCsv: true }),
        locations.map((location) => location.name),
      ),
    [searchParams, locations],
  );

  const selectedCategories = useMemo(
    // A link shared before 2026-12-23 may name a chain's own category, which no longer filters anything.
    () =>
      readListParam(searchParams, "category").filter((value) =>
        isAisleId(aisleOfValue(value)),
      ),
    [searchParams],
  );

  const selectedSourceCities = useMemo(() => {
    const selected = new Set(selectedLocations.map(normalizeForSearch));

    return locations
      .filter((location) => selected.has(normalizeForSearch(location.name)))
      .flatMap((location) => location.sourceCities);
  }, [locations, selectedLocations]);

  const selectedBrands = useMemo(
    () => readListParam(searchParams, "brand"),
    [searchParams],
  );

  // An unresolved location filter stays unfiltered rather than matching nothing.
  const allowedChains = useMemo(
    () =>
      selectedLocations.length > 0 && (locationsLoading || isStoreListMissing)
        ? null
        : resolveAllowedChains(selectedChains, selectedLocations, locations),
    [
      selectedChains,
      selectedLocations,
      locations,
      locationsLoading,
      isStoreListMissing,
    ],
  );

  return {
    selectedChains,
    selectedLocations,
    selectedSourceCities,
    selectedCategories,
    selectedBrands,
    activeFilterCount:
      selectedChains.length +
      selectedLocations.length +
      selectedCategories.length +
      selectedBrands.length,
    allowedChains,
    locationsReady: selectedLocations.length === 0 || !locationsLoading,
    haveLocationsFailed: selectedLocations.length > 0 && isStoreListMissing,
    ...filterParams,
  };
}
