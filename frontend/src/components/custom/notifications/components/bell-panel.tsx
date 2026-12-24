import { useTranslations } from "next-intl";

import BlockLoadingSpinner from "@/components/custom/common/feedback/block-loading-spinner";
import ScrollFadeArea from "@/components/custom/common/scroll-fade/scroll-fade-area";
import BellEmptyState from "@/components/custom/notifications/components/bell-empty-state";
import ShopOffersList from "@/components/custom/notifications/components/shop-offers-list";
import { useUser } from "@/context/user-context";
import { Link } from "@/i18n/navigation";
import { watchlistService } from "@/lib/api";
import type { BellDto } from "@/lib/api/types";
import { groupWatchlistItemsByProduct } from "@/lib/watchlist/watchlist-grouping-utils";
import { WATCHLIST_HREF } from "@/utils/links/watchlist-links";

interface IBellPanelProps {
  titleId: string;
  /** Undefined until the first answer. */
  bell: BellDto | undefined;
  isLoading: boolean;
  /** New when the panel opened: seen from then on, and marked until it closes. */
  newAtOpen: string[];
  onSelect: () => void;
}

export default function BellPanel({
  titleId,
  bell,
  isLoading,
  newAtOpen,
  onSelect,
}: IBellPanelProps) {
  const t = useTranslations("common.notifications");
  const { accountUser, isAuthenticated } = useUser();
  const watchlist = watchlistService.useGetCurrentUserWatchlist({
    enabled: isAuthenticated,
  });

  // Unknown pins read as pinned, or a slow profile would invite someone who already chose their stores.
  const hasPinnedStores = accountUser?.pinnedStores?.length !== 0;

  if (isLoading || watchlist.isLoading) {
    return (
      <div
        id={titleId}
        className="flex items-center justify-center gap-2 p-6 text-sm text-muted-foreground"
      >
        <BlockLoadingSpinner size={16} />
        {t("loading")}
      </div>
    );
  }

  if (!bell) {
    return (
      <p
        id={titleId}
        className="p-6 text-center text-sm text-pretty text-muted-foreground"
      >
        {t("loadError")}
      </p>
    );
  }

  if (bell.priceDrops.length === 0) {
    return (
      <BellEmptyState
        titleId={titleId}
        watchedCount={groupWatchlistItemsByProduct(watchlist.data ?? []).length}
        onSelect={onSelect}
      />
    );
  }

  return (
    <>
      <h2 id={titleId} className="border-b px-4 py-3">
        {hasPinnedStores ? t("title") : t("titleAllShops")}
      </h2>

      <ScrollFadeArea
        className="max-h-[min(65dvh,32rem)]"
        fadeClassName="from-popover h-10"
      >
        <ShopOffersList
          priceDrops={bell.priceDrops.map((drop) => ({
            ...drop,
            isNew: drop.isNew || newAtOpen.includes(drop.id),
          }))}
          hasPinnedStores={hasPinnedStores}
          onSelect={onSelect}
        />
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
