import { Star } from "lucide-react";
import { useTranslations } from "next-intl";

import PriceStack from "@/components/custom/price/price-stack";
import ShopPriceText from "@/components/custom/price/shop-price-text";
import PinStoresButton from "@/features/watchlist/components/price/pin-stores-button";
import type { ProductResponse } from "@/lib/cijene-api/schemas";
import { isPinnedChain } from "@/utils/geo/pinned-stores";
import { getCheapestChainByMinPrice } from "@/utils/price/product-price-utils";

interface ISuggestionPriceProps {
  product: ProductResponse;
  pinnedStoreChainCodes: string[];
}

/** Only today's price: a product nobody watches has no usual price to compare it with (owner, 2026-12-24). */
export default function SuggestionPrice({
  product,
  pinnedStoreChainCodes,
}: ISuggestionPriceProps) {
  const t = useTranslations("watchlist.price");

  if (pinnedStoreChainCodes.length === 0) {
    return <PriceStack primary={<PinStoresButton />} />;
  }

  const cheapest = getCheapestChainByMinPrice(
    product.chains.filter(({ chain }) =>
      isPinnedChain(chain, pinnedStoreChainCodes),
    ),
  );

  if (!cheapest) {
    return (
      <PriceStack
        primary={<span className="text-muted-foreground">{t("soldOut")}</span>}
      />
    );
  }

  return (
    <PriceStack
      primary={
        <>
          <Star className="size-6" aria-hidden="true" />
          <ShopPriceText
            avgCents={Math.round(cheapest.chain.avg_price * 100)}
            lowestCents={Math.round(cheapest.price * 100)}
          />
        </>
      }
    />
  );
}
