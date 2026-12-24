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
import { useMarkNewsSeen } from "@/lib/notifications/use-mark-news-seen";
import { WATCHLIST_HREF } from "@/utils/links/watchlist-links";

interface IBellPanelProps {
  titleId: string;
  /** Undefined until the first answer. */
  bell: BellDto | undefined;
  isLoading: boolean;
  onSelect: () => void;
}

export default function BellPanel({
  titleId,
  bell,
  isLoading,
  onSelect,
}: IBellPanelProps) {
  const t = useTranslations("common.notifications");
  const { accountUser } = useUser();
  // Mounted only while the bell is open, so these stay "novo" until it closes.
  const cards = useExpiringCards();
  const wasNew = useMarkNewsSeen([...(bell?.priceDrops ?? []), ...cards]);

  // Unknown pins read as pinned, or a slow profile would invite someone who already chose their stores.
  const hasPinnedStores = accountUser?.pinnedStores?.length !== 0;

  if (isLoading) return <BellNotice titleId={titleId} isLoading />;

  if (!bell) return <BellNotice titleId={titleId} />;

  const hasOffers = bell.priceDrops.length > 0;
  if (!hasOffers && cards.length === 0) {
    return <BellEmptyState titleId={titleId} onSelect={onSelect} />;
  }

  // The panel is named by its first heading.
  const offersTitleId = cards.length > 0 ? undefined : titleId;

  return (
    <>
      <ScrollFadeArea
        className="max-h-[min(65dvh,32rem)]"
        fadeClassName="from-popover h-10"
      >
        {cards.length > 0 && (
          <ExpiringCardsList
            titleId={titleId}
            cards={cards.map((card) => ({
              ...card,
              isNew: card.isNew || wasNew(card),
            }))}
            onSelect={onSelect}
          />
        )}

        {hasOffers ? (
          <>
            <h2 id={offersTitleId} className="border-b px-4 py-3">
              {hasPinnedStores ? t("title") : t("titleAllShops")}
            </h2>

            <ShopOffersList
              priceDrops={bell.priceDrops.map((drop) => ({
                ...drop,
                isNew: drop.isNew || wasNew(drop),
              }))}
              hasPinnedStores={hasPinnedStores}
              onSelect={onSelect}
            />
          </>
        ) : (
          <p className="px-4 py-3 text-sm text-muted-foreground">
            {t("noOffers")}
          </p>
        )}
      </ScrollFadeArea>

      <Link
        href={WATCHLIST_HREF}
        onClick={onSelect}
        className="block border-t px-4 py-3 text-center text-sm text-green-700 transition-colors hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        {t("allWatched")}
      </Link>
    </>
  );
}
