import { useLocale, useTranslations } from "next-intl";

import ShopPriceText from "@/components/custom/price/shop-price-text";
import type { IShopOffer } from "@/lib/notifications/group-by-shop";
import { formatQuantity } from "@/utils/format/strings";
import { formatPrice } from "@/utils/price/price";

interface IShopOfferRowProps {
  offer: IShopOffer;
}

export default function ShopOfferRow({
  offer: { drop, price },
}: IShopOfferRowProps) {
  const t = useTranslations("common.shopPrice");
  const locale = useLocale();
  const amount = formatQuantity(drop.sizeAmount?.toString());

  return (
    <li className="flex items-start justify-between gap-3 text-sm">
      <p className="min-w-0 text-pretty">
        {drop.name}
        {amount && drop.sizeUnit && (
          <span className="text-muted-foreground">
            {` (${amount}${drop.sizeUnit})`}
          </span>
        )}
      </p>

      <div className="shrink-0 text-right">
        <p className="font-bold text-green-700">
          <ShopPriceText
            avgCents={price.avgCents}
            lowestCents={price.lowestCents}
          />
        </p>
        <p className="text-xs text-muted-foreground">
          {t("usual", { price: formatPrice(drop.usualCents / 100, locale) })}
        </p>
      </div>
    </li>
  );
}
