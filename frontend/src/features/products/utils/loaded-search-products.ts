import type { ProductSearchResponse } from "@/lib/cijene-api/schemas";

// 300 barcodes keep the place prices request's URL near 4 KB.
export const PAGES_WITH_LOCATIONS = 3;

/** The search products a list and its filters show; a place filter prices only the first pages. */
export function loadedSearchProducts(
  pages: ProductSearchResponse[] | undefined,
  hasLocations: boolean,
) {
  const shown = hasLocations
    ? (pages ?? []).slice(0, PAGES_WITH_LOCATIONS)
    : (pages ?? []);

  return shown.flatMap((page) => page.products);
}
