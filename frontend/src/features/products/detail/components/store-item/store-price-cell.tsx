import { useLocale, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { StorePrice } from "@/lib/cijene-api/schemas";
import {
  getPriceExtreme,
  type PriceExtreme,
} from "@/features/products/utils/product-utils";
import { getStorePrice } from "@/features/products/detail/components/store-item/get-store-price";
import { formatPrice } from "@/utils/price/price";

function priceClass(extreme: PriceExtreme, isLocationPreferred: boolean) {
  if (extreme === "min") return "text-green-600";
  if (extreme === "max") return "text-red-700";

  return isLocationPreferred ? "text-gray-700" : "text-gray-500";
}

interface IStorePriceCellProps {
  price: StorePrice;
  isLocationPreferred: boolean;
  productMinPrice: number | null;
  productMaxPrice: number | null;
}

export default function StorePriceCell({
  price,
  isLocationPreferred,
  productMinPrice,
  productMaxPrice,
}: IStorePriceCellProps) {
  const t = useTranslations("productDetail.pricesTable");
  const locale = useLocale();
  const displayPrice = getStorePrice(price);

  if (displayPrice == null) return t("notAvailable");

  const priceExtreme = getPriceExtreme(
    displayPrice,
    productMinPrice,
    productMaxPrice,
  );

  return (
    <span className={cn(priceClass(priceExtreme, isLocationPreferred))}>
      {formatPrice(displayPrice, locale)}
    </span>
  );
}
