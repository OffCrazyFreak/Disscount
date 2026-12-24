import { useTranslations } from "next-intl";

import type { IWatchlistItemWithProduct } from "@/lib/watchlist/watchlist-types";
import { formatQuantity } from "@/utils/format/strings";
import { getMostFrequentCategory } from "@/utils/price/product-category-utils";

/** What the card says about the product itself; its prices come from elsewhere. */
export function useWatchlistProduct({
  product,
  isLoading,
}: IWatchlistItemWithProduct) {
  const t = useTranslations("watchlist.item");
  const amount = formatQuantity(product?.quantity);

  return {
    name: product?.name || (isLoading ? t("loading") : t("unavailable")),
    brand: product?.brand || null,
    quantity: amount && product?.unit ? `${amount}${product.unit}` : null,
    category: product ? getMostFrequentCategory(product) : null,
  };
}
