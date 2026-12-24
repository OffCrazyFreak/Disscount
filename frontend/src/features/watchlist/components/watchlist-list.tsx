import { Link } from "@/i18n/navigation";

import { Search, Eye } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import NoResults from "@/components/custom/common/feedback/no-results";
import BlockLoadingSpinner from "@/components/custom/common/feedback/block-loading-spinner";
import WatchlistAisleGroups from "@/features/watchlist/components/watchlist-aisle-groups";
import WatchlistItem from "@/features/watchlist/components/item/watchlist-item";
import WatchlistShopOffers from "@/features/watchlist/components/watchlist-shop-offers";
import { sortWatchedItems } from "@/features/watchlist/utils/sort-watched-items";
import { splitByShop } from "@/features/watchlist/utils/split-by-shop";
import { useMarkPriceDropsSeen } from "@/lib/notifications/use-mark-price-drops-seen";
import type {
  IPriceContext,
  IWatchedItem,
} from "@/lib/watchlist/watchlist-types";

interface IWatchlistListProps {
  items: IWatchedItem[];
  prices: IPriceContext;
  /** Its offers come first, when it has any. */
  shop: string | null;
  isLoading: boolean;
  /** Until every product loads its aisle is unknown, so the list stays ungrouped. */
  productsLoading: boolean;
  query: string;
}

export default function WatchlistList({
  items,
  prices,
  shop,
  isLoading,
  productsLoading,
  query,
}: IWatchlistListProps) {
  const t = useTranslations("watchlist");
  // Here and not on the page, so offers behind the other tab, a search or a spinner stay new.
  useMarkPriceDropsSeen(
    isLoading ? [] : items.flatMap(({ offer }) => offer ?? []),
  );

  if (isLoading) {
    return (
      <div className="grid place-items-center">
        <BlockLoadingSpinner />
      </div>
    );
  }

  if (items.length > 0) {
    const { inShop, others } = splitByShop(items, shop);
    const sorted = sortWatchedItems(others);

    return (
      <div className="space-y-3">
        {shop && inShop.length > 0 && (
          <WatchlistShopOffers
            shop={shop}
            items={inShop}
            prices={prices}
            hasOthers={others.length > 0}
          />
        )}

        {productsLoading ? (
          sorted.map((item) => (
            <WatchlistItem
              key={item.productApiId}
              item={item}
              prices={prices}
            />
          ))
        ) : (
          <WatchlistAisleGroups items={sorted} prices={prices} />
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
