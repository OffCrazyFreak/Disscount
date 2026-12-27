import LoadFailedLine from "@/components/custom/common/feedback/load-failed-line";
import SuggestionPrice from "@/features/watchlist/components/price/suggestion-price";
import WatchlistActionButton from "@/features/watchlist/components/item/watchlist-action-button";
import WatchlistItemCard from "@/features/watchlist/components/item/watchlist-item-card";
import { openModalUrl } from "@/lib/modal/modal-navigation";
import type { IWatchlistSearchItem } from "@/lib/watchlist/watchlist-types";

interface IWatchlistSuggestionsProps {
  items: IWatchlistSearchItem[];
  pinnedStoreChainCodes: string[];
  haveSomeFailed: boolean;
  onRetry: () => void;
}

export default function WatchlistSuggestions({
  items,
  pinnedStoreChainCodes,
  haveSomeFailed,
  onRetry,
}: IWatchlistSuggestionsProps) {
  return (
    <div className="space-y-3">
      {haveSomeFailed && <LoadFailedLine onRetry={onRetry} />}

      {items.map((item) => (
        <WatchlistItemCard
          key={item.productApiId}
          item={item}
          trailing={
            item.product && (
              <SuggestionPrice
                product={item.product}
                pinnedStoreChainCodes={pinnedStoreChainCodes}
              />
            )
          }
          actions={
            <WatchlistActionButton
              action="add"
              isDisabled={!item.product}
              onClick={() =>
                openModalUrl({
                  name: "watchlist",
                  ean: item.productApiId,
                  watchType: "percentage",
                })
              }
            />
          }
        />
      ))}
    </div>
  );
}
