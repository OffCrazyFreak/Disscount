import { useLocale, useTranslations } from "next-intl";

import { formatPrice } from "@/utils/price/price";

interface IShopPriceTextProps {
  avgCents: number;
  lowestCents: number;
}

/** The cheapest store's price, with "from" in front when the chain's stores differ. */
export default function ShopPriceText({
  avgCents,
  lowestCents,
}: IShopPriceTextProps) {
  const t = useTranslations("common.shopPrice");
  const locale = useLocale();
  const price = formatPrice(lowestCents / 100, locale);

  return lowestCents < avgCents ? t("from", { price }) : price;
}
