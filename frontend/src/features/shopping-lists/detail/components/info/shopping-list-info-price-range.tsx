import { useLocale, useTranslations } from "next-intl";

import { formatPrice } from "@/utils/price/price";
import ShoppingListPriceRangeSkeleton from "@/features/shopping-lists/detail/components/info/shopping-list-price-range-skeleton";

interface IShoppingListInfoPriceRangeProps {
  isLoading: boolean;
  hasAmount: boolean;
  min: number;
  avg: number;
  max: number;
}

export default function ShoppingListInfoPriceRange({
  isLoading,
  hasAmount,
  min,
  avg,
  max,
}: IShoppingListInfoPriceRangeProps) {
  const t = useTranslations("shoppingListDetail");
  const locale = useLocale();

  if (isLoading) return <ShoppingListPriceRangeSkeleton />;

  if (!hasAmount) return t("emptyValue");

  const range = t.rich("info.priceRange", {
    min: formatPrice(min, locale),
    avg: formatPrice(avg, locale),
    max: formatPrice(max, locale),
    low: (chunks) => <span className="text-green-700">{chunks}</span>,
    mid: (chunks) => <span className="text-gray-700">{chunks}</span>,
    high: (chunks) => <span className="text-red-700">{chunks}</span>,
  });

  return <span className="whitespace-nowrap">{range}</span>;
}
