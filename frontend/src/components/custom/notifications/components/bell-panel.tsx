import { useTranslations } from "next-intl";

import ScrollFadeArea from "@/components/custom/common/scroll-fade/scroll-fade-area";
import BellEmptyState from "@/components/custom/notifications/components/bell-empty-state";
import BellNotice from "@/components/custom/notifications/components/bell-notice";
import ExpiringCardsList from "@/components/custom/notifications/components/expiring-cards-list";
import ShopOffersList from "@/components/custom/notifications/components/shop-offers-list";
import { useUser } from "@/context/user-context";
import { Link } from "@/i18n/navigation";
import type { BellDto } from "@/lib/api/types";
import { useExpiringCards } from "@/lib/notifications/use-expiring-cards";
import { useWatchedCount } from "@/lib/notifications/use-watched-count";
import { useMarkNewsSeen } from "@/lib/notifications/use-mark-news-seen";
import { WATCHLIST_HREF } from "@/utils/links/watchlist-links";

interface IBellPanelProps {
  titleId: string;
  /** Undefined until the first answer. */
  bell: BellDto | undefined;
  isLoading: boolean;
  onRetry: () => void;
  onSelect: () => void;
}

export default function BellPanel({
  titleId,
  bell,
  isLoading,
  onRetry,
  onSelect,
}: IBellPanelProps) {
  const t = useTranslations("common.notifications");
  const { accountUser } = useUser();
  const hasNoOffers = bell?.priceDrops.length === 0;
  // Mounted only while the bell is open, so these stay "novo" until it closes.
  const cards = useExpiringCards();
  const watchedCount = useWatchedCount({ enabled: hasNoOffers });
  const watchesNothing = hasNoOffers && watchedCount === 0;
  const wasNew = useMarkNewsSeen([...(bell?.priceDrops ?? []), ...cards]);

  // Unknown pins read as pinned, or a slow profile would invite someone who already chose their stores.
  const hasPinnedStores = accountUser?.pinnedStores?.length !== 0;

  function noOffersText() {
    if (watchesNothing) return t("emptyNotWatching");

    return hasPinnedStores ? t("noOffers") : t("emptyWatching");
  }

  if (isLoading) return <BellNotice titleId={titleId} />;

  if (!bell) return <BellNotice titleId={titleId} onRetry={onRetry} />;

  if (hasNoOffers && cards.length === 0) {
    return <BellEmptyState titleId={titleId} onSelect={onSelect} />;
  }

  const offersTitle = hasPinnedStores ? t("title") : t("titleAllShops");

  return (
    <>
      {/* Without a card it names the panel and stays put; under a card it scrolls with its shops. */}
      {cards.length === 0 && (
        <h2 id={titleId} className="border-b px-4 py-3">
          {offersTitle}
        </h2>
      )}

      <ScrollFadeArea
        className="max-h-[min(65dvh,32rem)]"
        fadeClassName="from-popover h-10"
      >
        {cards.length > 0 && (
          <>
            <ExpiringCardsList
              titleId={titleId}
              cards={cards.map((card) => ({
                ...card,
                isNew: card.isNew || wasNew(card),
              }))}
              onSelect={onSelect}
            />

            {!hasNoOffers && (
              <h2 className="border-b px-4 py-3">{offersTitle}</h2>
            )}
          </>
        )}

        {!hasNoOffers && (
          <ShopOffersList
            priceDrops={bell.priceDrops.map((drop) => ({
              ...drop,
              isNew: drop.isNew || wasNew(drop),
            }))}
            hasPinnedStores={hasPinnedStores}
            onSelect={onSelect}
          />
        )}

        {hasNoOffers && watchedCount !== undefined && (
          <p className="px-4 py-3 text-sm text-muted-foreground">
            {noOffersText()}
          </p>
        )}
      </ScrollFadeArea>

      <Link
        href={watchesNothing ? "/products" : WATCHLIST_HREF}
        onClick={onSelect}
        className="block border-t px-4 py-3 text-center text-sm text-green-700 transition-colors hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        {watchesNothing ? t("findProduct") : t("allWatched")}
      </Link>
    </>
  );
}
