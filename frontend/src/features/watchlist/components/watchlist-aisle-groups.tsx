import { useTranslations } from "next-intl";

import AisleGroupHeader from "@/components/custom/aisles/aisle-group-header";
import WatchlistItem from "@/features/watchlist/components/item/watchlist-item";
import { DEFAULT_AISLE_ORDER } from "@/lib/aisles/aisle-order";
import { groupByAisle } from "@/lib/aisles/group-by-aisle";
import type {
  IPriceContext,
  IWatchedItem,
} from "@/lib/watchlist/watchlist-types";

interface IWatchlistAisleGroupsProps {
  /** Already in the order each group shows them. */
  items: IWatchedItem[];
  prices: IPriceContext;
}

/** The watchlist is the user's own, so it walks the default order; lists keep their own. */
export default function WatchlistAisleGroups({
  items,
  prices,
}: IWatchlistAisleGroupsProps) {
  const t = useTranslations("watchlist.list");

  const groups = groupByAisle(
    items,
    (item) => item.product?.aisle_id,
    DEFAULT_AISLE_ORDER,
  );

  return groups.map((group) => (
    <div key={group.aisleId ?? "other"} className="space-y-3">
      <AisleGroupHeader
        aisleId={group.aisleId}
        summary={t("aisleSummary", { count: group.items.length })}
      />
      {group.items.map((item) => (
        <WatchlistItem key={item.productApiId} item={item} prices={prices} />
      ))}
    </div>
  ));
}
