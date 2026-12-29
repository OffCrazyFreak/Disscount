import type {
  IFacetQuery,
  IIndexedProduct,
} from "@/features/products/utils/facets/facet-types";

function intersects(a: Set<string>, b: Set<string>): boolean {
  for (const value of a) {
    if (b.has(value)) return true;
  }

  return false;
}

export function matchesLocationOnly(
  query: IFacetQuery,
  product: IIndexedProduct,
): boolean {
  return (
    query.selectedLocationChains === null ||
    intersects(product.chainCodes, query.selectedLocationChains)
  );
}
