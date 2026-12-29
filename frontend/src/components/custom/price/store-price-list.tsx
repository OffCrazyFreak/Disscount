import { useTranslations } from "next-intl";

import ShopPriceText from "@/components/custom/price/shop-price-text";
import type { PriceDropDto, ShopPriceDto } from "@/lib/api/types";
import { savedPercent } from "@/lib/notifications/group-by-shop";
import { cn } from "@/lib/utils";
import { getChainLabel } from "@/utils/format/labels";

interface IStorePriceListProps {
  offer: PriceDropDto;
}

/** Every shop the product is on offer in, cheapest first as the server sends them. */
export default function StorePriceList({ offer }: IStorePriceListProps) {
  const t = useTranslations("products.storePrice");

  function shopLine(shop: ShopPriceDto) {
    return t.rich("line", {
      chain: getChainLabel(shop.chain),
      percentage: Math.round(savedPercent(offer.usualCents, shop.avgCents)),
      chainName: (chunks) => <span lang="hr">{chunks}</span>,
      price: () => (
        <ShopPriceText
          avgCents={shop.avgCents}
          lowestCents={shop.lowestCents}
        />
      ),
    });
  }

  return (
    <ul className="text-sm">
      {offer.shops.map((shop, index) => (
        <li key={shop.chain} className={cn(index === 0 && "text-primary")}>
          {shopLine(shop)}
        </li>
      ))}
    </ul>
  );
}
