import { toNearbyProduct } from "@/lib/cijene-api/nearby/nearby-shapes";
import type { ProductSort } from "@/lib/cijene-api/schemas";
import type { INearbyProduct } from "@/lib/offline/prices/lookup/find-nearby";
import { summarizeChainPrices } from "@/features/products/utils/product-list-prices";
import type { IProductListItem } from "@/features/products/typings/product-list-price-types";
import { compareHr } from "@/utils/format/strings";

export interface INearbyShape {
  sort: ProductSort;
  /** A chain or place filter narrows the stores the prices come from */
  isFiltered: boolean;
  isPlaced: boolean;
}

function byPrice(a: IProductListItem, b: IProductListItem): number {
  return (a.price?.minPrice ?? 0) - (b.price?.minPrice ?? 0);
}

// The other orders keep the closest names first, since the files lack what they need.
const ORDERS: Partial<
  Record<ProductSort, (a: IProductListItem, b: IProductListItem) => number>
> = {
  price_asc: byPrice,
  price_desc: (a, b) => byPrice(b, a),
  name: (a, b) => compareHr(a.product.name ?? "", b.product.name ?? ""),
};

/** The search results as this phone can show them, filtered already and ordered like the online ones. */
export function nearbySearchItems(
  found: INearbyProduct[],
  { sort, isFiltered, isPlaced }: INearbyShape,
): IProductListItem[] {
  const items = found.map((nearby) => {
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
  const order = ORDERS[sort];

  return order ? items.sort(order) : items;
}
