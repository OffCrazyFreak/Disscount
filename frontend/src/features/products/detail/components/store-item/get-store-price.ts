import type { StorePrice } from "@/lib/cijene-api/schemas";

export function getStorePrice(price: StorePrice): number | null {
  return price.special_price ?? price.regular_price;
}
