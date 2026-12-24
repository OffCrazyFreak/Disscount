import type { QueryClient } from "@tanstack/react-query";

import { NOTIFICATION_QUERY_KEYS } from "@/lib/api/notifications/keys";
import { WATCHLIST_QUERY_KEYS } from "@/lib/api/watchlist/keys";
import type {
  BellDto,
  ExpiringCardDto,
  WatchlistItemDto,
} from "@/lib/api/types";
import { editCachedData } from "@/lib/offline/queue/edit-cached-data";
import type { IQueuedChange } from "@/lib/offline/queue/queued-change";

/** The last rule of a product takes its offer out of the bell too, unless another barcode of it is watched. */
export function dropUnwatchedOffers(
  queryClient: QueryClient,
  entry: IQueuedChange,
) {
  const { change } = entry;
  if (change.kind !== "watchDelete") return;

  const watches =
    queryClient.getQueryData<WatchlistItemDto[]>(WATCHLIST_QUERY_KEYS.me) ?? [];
  const removed = watches.find((watch) => watch.id === change.watchId);
  const isStillWatched = watches.some(
    (watch) =>
      watch !== removed && watch.productApiId === removed?.productApiId,
  );
  if (!removed || isStillWatched) return;

  editCachedData<BellDto>(
    queryClient,
    NOTIFICATION_QUERY_KEYS.bell,
    (bell) =>
      bell && {
        ...bell,
        priceDrops: bell.priceDrops
          .map((drop) => ({
            ...drop,
            productApiIds: drop.productApiIds.filter(
              (id) => id !== removed.productApiId,
            ),
          }))
          .filter((drop) => drop.productApiIds.length > 0),
      },
  );
}

/** A card archived, deleted or given another date is no longer about to end; a new name shows at once. */
export function updateExpiringCard(
  queryClient: QueryClient,
  { change }: IQueuedChange,
) {
  if (!("cardId" in change) || change.kind === "cardPin") return;
  // Only the server knows whether a card out of the archive is about to end.
  if (change.kind === "cardArchive" && !change.archived) return;

  function updated(card: ExpiringCardDto): ExpiringCardDto[] {
    if (!("cardId" in change) || card.cardId !== change.cardId) return [card];
    if (change.kind !== "cardPut") return [];
    if (change.data.expiresOn !== card.expiresOn) return [];

    const { cardName, cardType, storeName, chainCode } = change.data;
    return [
      { ...card, cardName, cardType, storeName, chainCode: chainCode ?? null },
    ];
  }

  editCachedData<BellDto>(
    queryClient,
    NOTIFICATION_QUERY_KEYS.bell,
    (bell) =>
      bell && { ...bell, expiringCards: bell.expiringCards.flatMap(updated) },
  );
}
