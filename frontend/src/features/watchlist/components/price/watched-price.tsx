import { Star } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import PriceStack from "@/components/custom/price/price-stack";
import ShopPriceText from "@/components/custom/price/shop-price-text";
import PinStoresButton from "@/features/watchlist/components/price/pin-stores-button";
import StorePricePopover from "@/features/watchlist/components/price/store-price-popover";
import StorePriceTooltip from "@/features/watchlist/components/price/store-price-tooltip";
import type { PriceDropDto, WatchedPriceDto } from "@/lib/api/types";
import { openModalUrl } from "@/lib/modal/modal-navigation";
import { savedPercent } from "@/lib/notifications/group-by-shop";
import { cn } from "@/lib/utils";
import { formatPrice } from "@/utils/price/price";

interface IWatchedPriceProps {
  price: WatchedPriceDto;
  offer: PriceDropDto | undefined;
  /** The view of one shop shows that shop's price, pinned stores or not. */
  shopChain?: string;
  hasPinnedStores: boolean;
}

/** Today's price in the person's stores, and the usual one under it. */
export default function WatchedPrice({
  price,
  offer,
  shopChain,
  hasPinnedStores,
}: IWatchedPriceProps) {
  const t = useTranslations("watchlist.price");
  const tPrice = useTranslations("common.shopPrice");
  const locale = useLocale();

  const { usualCents } = price;
  const shop = offer?.shops.find(({ chain }) => chain === shopChain);
  const avgCents = shop?.avgCents ?? price.bestAvgCents;
  const lowestCents = shop?.lowestCents ?? price.bestLowestCents;

  function todayText() {
    if (avgCents === null || lowestCents === null) {
      return <span className="text-muted-foreground">{t("soldOut")}</span>;
    }

    const text = (
      <span>
        <ShopPriceText avgCents={avgCents} lowestCents={lowestCents} />
        {offer &&
          ` (-${Math.round(savedPercent(offer.usualCents, avgCents))}%)`}
      </span>
    );

    const button = (
      <button
        type="button"
        onClick={() => openModalUrl({ name: "settings", tab: "preference" })}
        className={cn(
          "relative z-20 flex cursor-pointer items-center gap-2 rounded-sm transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
          offer && "font-bold text-green-700",
        )}
      >
        <Star className="size-6" aria-hidden="true" />
        {text}
        {/* The price is the visible label, so it leads the name for screen readers and voice control. */}
        <span className="sr-only">{t("srSuffix")}</span>
      </button>
    );

    if (!offer) return button;

    return (
      <>
        <StorePriceTooltip offer={offer}>{button}</StorePriceTooltip>
        <StorePricePopover offer={offer} label={t("offersInfo")} />
      </>
    );
  }

  return (
    <PriceStack
      primary={hasPinnedStores || shop ? todayText() : <PinStoresButton />}
      secondary={
        <span className="text-muted-foreground">
          {usualCents === null
            ? t("shortHistory")
            : tPrice("usual", { price: formatPrice(usualCents / 100, locale) })}
        </span>
      }
    />
  );
}
