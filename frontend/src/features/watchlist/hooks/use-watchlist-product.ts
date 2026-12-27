import { useTranslations } from "next-intl";

import type { IWatchlistItemWithProduct } from "@/lib/watchlist/watchlist-types";
import { formatQuantity } from "@/utils/format/strings";
import { getMostFrequentCategory } from "@/utils/price/product-category-utils";

function missingNameKey(isLoading: boolean, hasFailed: boolean) {
  if (isLoading) return "loading";

  return hasFailed ? "loadFailed" : "unavailable";
}

/** What the card says about the product itself; its prices come from elsewhere. */
export function useWatchlistProduct({
  product,
  isLoading,
  hasFailed,
}: IWatchlistItemWithProduct) {
  const t = useTranslations("watchlist.item");
  const amount = formatQuantity(product?.quantity);

  return {
    name: product?.name || t(missingNameKey(isLoading, hasFailed)),
    brand: product?.brand || null,
    quantity: amount && product?.unit ? `${amount}${product.unit}` : null,
    category: product ? getMostFrequentCategory(product) : null,
  };
}
