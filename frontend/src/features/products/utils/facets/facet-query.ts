import type { ProductResponse } from "@/lib/cijene-api/schemas";
import type { IStoreLocation } from "@/typings/store-location";
import { normalizeForSearch } from "@/utils/format/strings";
import { normalizeChainCode } from "@/features/products/utils/product-filters";
import type {
  IFacetQuery,
  IFacetSelections,
  IIndexedProduct,
  ILocationChains,
} from "@/features/products/utils/facets/facet-types";

function indexProduct(product: ProductResponse): IIndexedProduct {
  return {
    chainCodes: new Set(
      product.chains.map((chainProduct) =>
        normalizeChainCode(chainProduct.chain),
      ),
    ),
  };
}

function toLocationChains(locations: IStoreLocation[]): ILocationChains[] {
  return locations.map((location) => ({
    name: location.name,
    chains: new Set(location.chains.map(normalizeChainCode)),
  }));
}

/** Every chain reachable in the selected cities, or null when none is selected */
function resolveLocationChains(
  locations: ILocationChains[],
  selectedNames: Set<string>,
): Set<string> | null {
  if (selectedNames.size === 0) return null;

  return new Set(
    locations
      .filter((location) =>
        selectedNames.has(normalizeForSearch(location.name)),
      )
      .flatMap((location) => [...location.chains]),
  );
}

export function buildFacetQuery(
  products: ProductResponse[],
  locations: IStoreLocation[],
  selections: IFacetSelections,
): IFacetQuery {
  const locationChains = toLocationChains(locations);

  return {
    indexed: products.map(indexProduct),
    locations: locationChains,
    selectedChains: new Set(selections.chains.map(normalizeChainCode)),
    selectedLocationChains: resolveLocationChains(
      locationChains,
      new Set(selections.locations.map(normalizeForSearch)),
    ),
  };
}
