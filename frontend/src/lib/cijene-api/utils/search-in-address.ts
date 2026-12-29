import { PRODUCT_SEARCH_LIMIT } from "@/constants/products";
import { isAisleId } from "@/lib/aisles/aisle-order";
import {
  PRODUCT_SORTS,
  type ProductSort,
  type SearchProductsParams,
} from "@/lib/cijene-api/schemas";
import { aisleOfValue } from "@/lib/cijene-api/utils/category-values";
import { searchNarrowing } from "@/lib/cijene-api/utils/search-narrowing";
import { type IReadableParams, readListParam } from "@/utils/format/generic";

function isProductSort(value: string | null): value is ProductSort {
  return PRODUCT_SORTS.includes(value as ProductSort);
}

/** Best match when absent or unknown. */
export function sortInAddress(params: IReadableParams): ProductSort {
  const value = params.get("sort");

  return isProductSort(value) ? value : "best";
}

/** A link shared before 2026-12-23 may name a chain's own category, which no longer filters anything. */
export function categoriesInAddress(params: IReadableParams): string[] {
  return readListParam(params, "category").filter((value) =>
    isAisleId(aisleOfValue(value)),
  );
}

export function brandsInAddress(params: IReadableParams): string[] {
  return readListParam(params, "brand");
}

/** What the results page asks the backend for when it opens at this address. */
export function searchInAddress(
  params: IReadableParams,
): Omit<SearchProductsParams, "page"> {
  return {
    q: (params.get("q") ?? "").trim(),
    limit: PRODUCT_SEARCH_LIMIT,
    sort: sortInAddress(params),
    ...searchNarrowing(categoriesInAddress(params), brandsInAddress(params)),
  };
}
