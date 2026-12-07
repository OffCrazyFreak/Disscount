"use client";

import { IWatchlistItemWithProduct } from "@/features/watchlist/utils/watchlist-utils";
import { useWatchlistItem } from "@/features/watchlist/hooks/use-watchlist-item";
import WatchlistItemDiscountInfo from "@/features/watchlist/components/watchlist-item-discount-info";
import WatchlistActionButton from "@/features/watchlist/components/watchlist-action-button";
import WatchlistThresholdBadges from "@/features/watchlist/components/watchlist-threshold-badges";
import ProductCard from "@/components/custom/product/product-card";
import { usePrimeProductNavigation } from "@/hooks/state/use-product-navigation";
import QueuedChangeChip from "@/components/custom/offline/queued-change-chip";
import { useHasRefusedChange } from "@/lib/offline/list-queue/use-queued-changes";

interface IWatchlistItemProps {
  item: IWatchlistItemWithProduct;
  actionMode?: "remove" | "add";
  showThresholdBadges?: boolean;
}

export default function WatchlistItem({
  item,
  actionMode = "remove",
  showThresholdBadges = true,
}: IWatchlistItemProps) {
  const {
    watchlistItems,
    productApiId,
    product,
    discountInfo,
    isLoading,
    error,
  } = item;
  const isAddMode = actionMode === "add";

  const {
    isRemoving,
    handleRemove,
    productName,
    productBrand,
    quantityWithUnit,
    category,
    hasPinnedStores,
    preferredStores,
    totalStores,
    isWatchRequirementAchieved,
    handleBadgeClick,
    handleOpenWatchlistModal,
  } = useWatchlistItem(item);

  const primeProductNavigation = usePrimeProductNavigation();
  const hasRefusedChange = useHasRefusedChange(
    watchlistItems.map((watch) => watch.id),
  );

  return (
    <ProductCard
      ean={productApiId}
      name={productName}
      brand={productBrand}
      category={category}
      quantity={quantityWithUnit}
      isLoading={isLoading}
      onNavigate={() => primeProductNavigation(productApiId, product)}
      trailing={
        <WatchlistItemDiscountInfo
          discountInfo={discountInfo}
          hasPinnedStores={hasPinnedStores}
          preferredStores={preferredStores}
          totalStores={totalStores}
          isLoading={isLoading}
          error={error}
        />
      }
      actions={
        <div className="flex flex-col items-center gap-2 sm:flex-row-reverse">
          <WatchlistActionButton
            visibilityClassName="shrink-0"
            isAddMode={isAddMode}
            isRemoving={isRemoving}
            hasProduct={Boolean(product)}
            onAdd={handleOpenWatchlistModal}
            onRemove={handleRemove}
          />

          {showThresholdBadges && (
            <WatchlistThresholdBadges
              items={watchlistItems}
              disabled={!product}
              isAchieved={isWatchRequirementAchieved}
              onEdit={handleBadgeClick}
            />
          )}

          <QueuedChangeChip isRefused={hasRefusedChange} />
        </div>
      }
    />
  );
}
