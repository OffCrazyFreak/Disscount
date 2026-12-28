import type { ProductResponse } from "@/lib/cijene-api/schemas";
import type { IStoreLocation } from "@/typings/store-location";
import type {
  IFacetSelections,
  IProductFacets,
} from "@/features/products/utils/facets/facet-types";
import { buildFacetQuery } from "@/features/products/utils/facets/facet-query";
import {
  countChains,
  countLocations,
} from "@/features/products/utils/facets/facet-counters";

export type { IFacetOption } from "@/features/products/utils/facets/facet-types";

/** Counted against all other active facets, so a facet never narrows its own dropdown. */
export function computeProductFacets(
  products: ProductResponse[],
  locations: IStoreLocation[],
  selections: IFacetSelections,
  chainUniverse: string[],
): IProductFacets {
  const query = buildFacetQuery(products, locations, selections);

  return {
    chains: countChains(query, chainUniverse),
    locations: countLocations(query),
  };
}
