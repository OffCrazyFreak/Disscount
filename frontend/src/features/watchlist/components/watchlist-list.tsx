import { Link } from "@/i18n/navigation";

import { Search, Eye } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import NoResults from "@/components/custom/common/feedback/no-results";
import BlockLoadingSpinner from "@/components/custom/common/feedback/block-loading-spinner";
import WatchlistAisleGroups from "@/features/watchlist/components/watchlist-aisle-groups";
import WatchlistItem from "@/features/watchlist/components/watchlist-item";
import { sortWatchlistItemsByDiscount } from "@/features/watchlist/utils/watchlist-utils";
import { IWatchlistSearchItem } from "@/lib/watchlist/watchlist-types";

interface IWatchlistListProps {
  items: IWatchlistSearchItem[];
  isLoading: boolean;
  /** Until every product loads its aisle is unknown, so the list stays ungrouped. */
  productsLoading: boolean;
  query: string;
  hasPinnedStores: boolean;
}

export default function WatchlistList({
  items,
  isLoading,
  productsLoading,
  query,
  hasPinnedStores,
}: IWatchlistListProps) {
  const t = useTranslations("watchlist");

  if (isLoading) {
    return (
      <div className="grid place-items-center">
        <BlockLoadingSpinner />
      </div>
    );
  }

  if (items.length > 0) {
    const sorted = sortWatchlistItemsByDiscount(items, hasPinnedStores);

    return (
      <div className="space-y-3">
        {productsLoading ? (
          sorted.map((item) => (
            <WatchlistItem key={item.productApiId} item={item} />
          ))
        ) : (
          <WatchlistAisleGroups items={sorted} />
        )}
      </div>
    );
  }

  if (query) {
    return (
      <NoResults
        icon={<Search className="size-12 text-gray-400 mx-auto mb-4" />}
      />
    );
  }

  return (
    <div className="text-center py-12">
      <Eye className="size-12 text-gray-400 mx-auto mb-4" />
      <h3 className="text-lg font-semibold text-foreground mb-2">
        {t("list.emptyTitle")}
      </h3>

      <p className="text-gray-600 mb-6">{t("list.emptyDescription")}</p>

      <Button asChild effect="shineHover">
        <Link href="/products">
          <Search aria-hidden="true" className="size-5" />
          {t("list.searchProducts")}
        </Link>
      </Button>
    </div>
  );
}
