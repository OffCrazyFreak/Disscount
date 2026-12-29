import type { SearchProductsParams } from "@/lib/cijene-api/schemas";

function sortedOrNone(values: string[]): string[] | undefined {
  return values.length > 0 ? [...values].sort() : undefined;
}

/** The filters the backend applies; sorted and left out when empty, so one filter set shares one cache entry. */
export function searchNarrowing(
  categories: string[],
  brands: string[],
): Pick<SearchProductsParams, "category" | "brand"> {
  return { category: sortedOrNone(categories), brand: sortedOrNone(brands) };
}
