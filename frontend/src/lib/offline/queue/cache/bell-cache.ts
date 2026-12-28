import type { QueryClient } from "@tanstack/react-query";

import { NOTIFICATION_QUERY_KEYS } from "@/lib/api/notifications/keys";
import { WATCHLIST_QUERY_KEYS } from "@/lib/api/watchlist/keys";
import type {
  BellDto,
  ExpiringCardDto,
  WatchlistItemDto,
} from "@/lib/api/types";
import { editCachedData } from "@/lib/offline/queue/cache/edit-cached-data";
import type { IQueuedChange } from "@/lib/offline/queue/queued-change";
import { daysBetween, zagrebClock } from "@/lib/store-hours/zagreb-clock";

/** The last rule of a product takes its offer out of the bell too, unless another barcode of it is watched. */
export function dropUnwatchedOffers(
  queryClient: QueryClient,
  entry: IQueuedChange,
) {
  const { change } = entry;
  if (change.kind !== "watchDelete") return;

  const watches =
    queryClient.getQueryData<WatchlistItemDto[]>(WATCHLIST_QUERY_KEYS.me) ?? [];
  const removed = watches.find(
    (watch) => watch.id === change.watchId || watch.id === change.deviceId,
  );
  const isStillWatched = watches.some(
    (watch) =>
      watch.id !== change.watchId &&
      watch.id !== change.deviceId &&
      watch.productApiId === removed?.productApiId,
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

/** The same 7 days the server warns ahead. */
const WARNING_DAYS = 7;

function isAboutToEnd(expiresOn: string): boolean {
  const daysLeft = daysBetween(zagrebClock(new Date()).date, expiresOn);

  return daysLeft >= 0 && daysLeft <= WARNING_DAYS;
}

/** A card archived, deleted or no longer about to end leaves the bell; a new name or date shows at once. */
export function applyToExpiringCards(
  cards: ExpiringCardDto[],
  { change }: IQueuedChange,
): ExpiringCardDto[] {
  if (!("cardId" in change) || change.kind === "cardPin") return cards;
  // Only the server knows whether a card out of the archive is about to end.
  if (change.kind === "cardArchive" && !change.archived) return cards;

  return cards.flatMap((card) => {
    if (card.cardId !== change.cardId) return [card];
    if (change.kind !== "cardPut") return [];

    const { cardName, cardType, storeName, chainCode, expiresOn } = change.data;
    const renamed = {
      ...card,
      cardName,
      cardType,
      storeName,
      chainCode: chainCode ?? null,
    };
    if (expiresOn === card.expiresOn) return [renamed];

    // The person has just typed this date, so it is not news.
    return expiresOn && isAboutToEnd(expiresOn)
      ? [{ ...renamed, expiresOn, isNew: false }]
      : [];
  });
}
