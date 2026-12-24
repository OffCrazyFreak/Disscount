"use client";

import type { MouseEvent } from "react";
import { useTranslations } from "next-intl";

import QueuedChangeChip from "@/components/custom/offline/queued-change-chip";
import PriceStack from "@/components/custom/price/price-stack";
import { Skeleton } from "@/components/ui/skeleton";
import WatchedPrice from "@/features/watchlist/components/price/watched-price";
import WatchlistActionButton from "@/features/watchlist/components/item/watchlist-action-button";
import WatchlistItemCard from "@/features/watchlist/components/item/watchlist-item-card";
import WatchlistThresholdBadges from "@/features/watchlist/components/item/watchlist-threshold-badges";
import useWatchlistRemoval from "@/features/watchlist/hooks/use-watchlist-removal";
import { WatchType } from "@/lib/api";
import type { WatchlistItemDto } from "@/lib/api/types";
import { openModalUrl } from "@/lib/modal/modal-navigation";
import {
  useHasRefusedChange,
  useHasRefusedDelete,
} from "@/lib/offline/queue/use-queued-changes";
import { isRuleMet } from "@/features/watchlist/utils/is-rule-met";
import type {
  IPriceContext,
  IWatchedItem,
} from "@/lib/watchlist/watchlist-types";

interface IWatchlistItemProps {
  item: IWatchedItem;
  prices: IPriceContext;
  /** Set in the view of one shop, whose price the card then shows. */
  shopChain?: string;
}

export default function WatchlistItem({
  item,
  prices,
  shopChain,
}: IWatchlistItemProps) {
  const t = useTranslations("watchlist.price");
  const { watchlistItems, productApiId, product, price, offer } = item;
  const { isRemoving, handleRemove } = useWatchlistRemoval(watchlistItems);

  const watchIds = watchlistItems.map((watch) => watch.id);
  const hasRefusedChange = useHasRefusedChange(watchIds);
  const isRefusedDelete = useHasRefusedDelete(watchIds);

  function isAchieved(rule: WatchlistItemDto): boolean {
    // The price on the card, so a badge never claims more than the shop on screen gives.
    const shown = offer?.shops.find(({ chain }) => chain === shopChain);
    const avgCents = shown?.avgCents ?? price?.bestAvgCents ?? null;

    if (!price || price.usualCents === null || avgCents === null) return false;

    return isRuleMet(rule, price.usualCents, avgCents);
  }

  function editRule(
    event: MouseEvent<HTMLButtonElement>,
    watchType: WatchType,
  ) {
    event.preventDefault();
    event.stopPropagation();

    openModalUrl({
      name: "watchlist",
      ean: productApiId,
      watchType: watchType === WatchType.absolute ? "absolute" : "percentage",
    });
  }

  function priceColumn() {
    if (prices.pricesLoading) {
      return (
        <PriceStack
          primary={<Skeleton className="h-4 w-24" />}
          secondary={<Skeleton className="h-4 w-20" />}
        />
      );
    }

    if (!prices.hasPrices) {
      return <p className="text-sm text-destructive">{t("loadError")}</p>;
    }

    if (!price) {
      return (
        <p className="text-sm text-pretty text-muted-foreground">
          {t("checking")}
        </p>
      );
    }

    return (
      <WatchedPrice
        price={price}
        offer={offer}
        shopChain={shopChain}
        hasPinnedStores={prices.hasPinnedStores}
      />
    );
  }

  return (
    <WatchlistItemCard
      item={item}
      isDimmed={isRefusedDelete}
      trailing={priceColumn()}
      actions={
        <>
          <WatchlistActionButton
            action="remove"
            isDisabled={isRemoving}
            isBusy={isRemoving}
            onClick={handleRemove}
          />

          <WatchlistThresholdBadges
            items={watchlistItems}
            disabled={!product}
            isAchieved={isAchieved}
            onEdit={editRule}
          />

          <QueuedChangeChip isRefused={hasRefusedChange} />
        </>
      }
    />
  );
}
