import { toNearbyProduct } from "@/lib/cijene-api/nearby/nearby-shapes";
import type { INearbyProduct } from "@/lib/offline/prices/lookup/find-nearby";
import { summarizeChainPrices } from "@/features/products/utils/prices/product-list-prices";
import type { IProductListItem } from "@/features/products/typings/product-list-price-types";

export interface INearbyShape {
  /** A chain or place filter narrows the stores the prices come from */
  isFiltered: boolean;
  isPlaced: boolean;
}

/** The search results as this phone can show them, filtered and ordered already. */
export function nearbySearchItems(
  found: INearbyProduct[],
  { isFiltered, isPlaced }: INearbyShape,
): IProductListItem[] {
  return found.map((nearby) => {
    const product = toNearbyProduct(nearby.askedKey, nearby, undefined);
    const chains = isFiltered
      ? new Set(product.chains.map(({ chain }) => chain.toLowerCase()))
      : null;
    const price = summarizeChainPrices(product, chains);

    return {
      product,
      price:
        price && isPlaced ? { ...price, scope: "locations" as const } : price,
    };
  });
}
