import { useTranslations } from "next-intl";
import LastSyncedLabel from "@/components/custom/offline/last-synced-label";
import CreateDiscountedListButton from "@/features/watchlist/components/create-discounted-list-button";
import type { IWatchedItem } from "@/lib/watchlist/watchlist-types";

interface IWatchlistHeaderProps {
  query: string;
  itemCount: number;
  pricesUpdatedAt: number;
  /** Every watched product, whatever the search shows. */
  watchedItems: IWatchedItem[];
  shop: string | null;
  isLoading: boolean;
}

export default function WatchlistHeader({
  query,
  itemCount,
  pricesUpdatedAt,
  watchedItems,
  shop,
  isLoading,
}: IWatchlistHeaderProps) {
  const t = useTranslations("watchlist");

  return (
    <div className="flex items-center justify-between gap-4 flex-wrap">
      <div className="flex flex-col">
        {/* The tab already names the list; only a search needs its own line. */}
        {query.length > 0 && (
          <h3>{t("header.searchResultsTitle", { query, count: itemCount })}</h3>
        )}

        {pricesUpdatedAt > 0 && (
          <LastSyncedLabel
            updatedAt={pricesUpdatedAt}
            label={(time) => t("header.pricesUpdated", { time })}
          />
        )}
      </div>

      {/* Stays mounted through a background refetch, which would otherwise pop the button off screen and back. */}
      <CreateDiscountedListButton
        items={watchedItems}
        tappedShop={shop}
        isLoading={isLoading}
      />
    </div>
  );
}
