import { useId } from "react";
import { ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";

import ShopOfferRow from "@/components/custom/notifications/components/shop-offer-row";
import StoreChainLogo from "@/components/custom/store-chain/store-chain-logo";
import { Badge } from "@/components/ui/badge";
import { Link } from "@/i18n/navigation";
import { countEvent } from "@/lib/analytics/count-event";
import type { IShopOffers } from "@/lib/notifications/group-by-shop";
import { getChainLabel } from "@/utils/format/labels";
import { watchlistShopHref } from "@/utils/links/watchlist-links";

/** Past two, a busy Wednesday would push the other shops out of sight (owner, 2026-12-24). */
const SHOWN_OFFERS = 2;

interface IShopOffersLinkProps {
  shop: IShopOffers;
  onSelect: () => void;
}

export default function ShopOffersLink({
  shop,
  onSelect,
}: IShopOffersLinkProps) {
  const t = useTranslations("common.notifications");
  const id = useId();

  function handleClick() {
    countEvent("bell-shop-tapped");
    onSelect();
  }

  const more = shop.offers.length - SHOWN_OFFERS;

  return (
    <Link
      href={watchlistShopHref(shop.chain)}
      onClick={handleClick}
      // One id per part, or a screen reader runs the words together.
      aria-labelledby={`${id}-shop ${id}-new ${id}-count`}
      aria-describedby={`${id}-offers`}
      className="block space-y-2 px-4 py-3 transition-colors hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    >
      <div className="flex items-center gap-3">
        <span
          className="relative size-8 shrink-0 overflow-hidden rounded-sm border bg-white"
          aria-hidden="true"
        >
          <StoreChainLogo
            chain={shop.chain}
            width={32}
            height={32}
            className="object-contain"
          />
        </span>

        <span id={`${id}-shop`} className="min-w-0 truncate" lang="hr">
          {getChainLabel(shop.chain)}
        </span>

        {shop.hasNew && (
          <Badge id={`${id}-new`} variant="primarySoft">
            {t("new")}
          </Badge>
        )}

        <span
          id={`${id}-count`}
          className="ml-auto shrink-0 text-xs text-muted-foreground"
        >
          {t("productCount", { count: shop.offers.length })}
        </span>

        <ChevronRight
          className="size-4 shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
      </div>

      <div id={`${id}-offers`} className="space-y-2 pl-11">
        <ul className="space-y-2">
          {shop.offers.slice(0, SHOWN_OFFERS).map((offer) => (
            <ShopOfferRow key={offer.drop.id} offer={offer} />
          ))}
        </ul>

        {more > 0 && (
          <p className="text-sm text-green-700">{t("more", { count: more })}</p>
        )}
      </div>
    </Link>
  );
}
