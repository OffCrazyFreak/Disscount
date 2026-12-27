import type { QueryClient } from "@tanstack/react-query";

import { getCacheIdentity } from "@/lib/offline/cache/cache-identity";
import { editCachedData } from "@/lib/offline/queue/cache/edit-cached-data";
import { DIGITAL_CARD_QUERY_KEYS } from "@/lib/api/digital-cards/keys";
import { FAVORITE_STORE_QUERY_KEYS } from "@/lib/api/favorite-stores/keys";
import { NOTIFICATION_QUERY_KEYS } from "@/lib/api/notifications/keys";
import { SHOPPING_LIST_QUERY_KEYS } from "@/lib/api/shopping-lists/keys";
import { WATCHLIST_QUERY_KEYS } from "@/lib/api/watchlist/keys";
import type {
  BellDto,
  DigitalCardDto,
  FavoriteStoreDto,
  ShoppingListDto,
  ShoppingListItemDto,
  UserDto,
  WatchlistItemDto,
} from "@/lib/api/types";
import { PUSH_QUERY_KEYS } from "@/lib/api/push/keys";
import type { EmailDto } from "@/lib/api/schemas/push/weekly-email";
import type { PushDto } from "@/lib/api/schemas/push/push";
import { USER_QUERY_KEYS } from "@/lib/api/users/keys";
import { WEEKLY_EMAIL_KEY } from "@/lib/api/weekly-email/queries";
import {
  applyToProfile,
  applyToPush,
  applyToWeeklyEmail,
} from "@/lib/offline/queue/cache/apply-settings";
import {
  applyToCards,
  applyToFavorites,
  applyToItems,
  applyToList,
  applyToLists,
  applyToWatchlist,
} from "@/lib/offline/queue/cache/apply-change";
import {
  applyToExpiringCards,
  dropUnwatchedOffers,
} from "@/lib/offline/queue/cache/bell-cache";
import { queryRootsOf } from "@/lib/offline/queue/cache/area-query-keys";
import {
  areaOf,
  isCreate,
  type IQueuedChange,
} from "@/lib/offline/queue/queued-change";
import { getQueuedChanges, queueReady } from "@/lib/offline/queue/queue-state";

// A refused create stays layered to carry its red chip; a refused edit or delete would hide what the server has.
function layered() {
  return getQueuedChanges().filter(
    (entry) => entry.status === "pending" || isCreate(entry.change),
  );
}

export function withQueuedList(list: ShoppingListDto | undefined, id: string) {
  return layered().reduce<ShoppingListDto | undefined>(
    (current, entry) =>
      "listId" in entry.change && entry.change.listId === id
        ? applyToList(current, entry)
        : current,
    list,
  );
}

export function withQueuedLists(lists: ShoppingListDto[]) {
  return layered().reduce(applyToLists, lists);
}

export function withQueuedItems(items: ShoppingListItemDto[]) {
  return layered().reduce(applyToItems, items);
}

export function withQueuedWatchlist(
  watches: WatchlistItemDto[],
  productApiId?: string,
) {
  return layered().reduce(
    (current, entry) => applyToWatchlist(current, entry, productApiId),
    watches,
  );
}

export function withQueuedCards(cards: DigitalCardDto[]) {
  return layered().reduce(applyToCards, cards);
}

export function withQueuedFavorites(favorites: FavoriteStoreDto[]) {
  return layered().reduce(applyToFavorites, favorites);
}

/** The person's own unsent card changes, on top of an answer that does not know them yet. */
export function withQueuedCardsInBell(bell: BellDto): BellDto {
  return {
    ...bell,
    expiringCards: layered().reduce(applyToExpiringCards, bell.expiringCards),
  };
}

export function withQueuedProfile(user: UserDto) {
  return layered().reduce(applyToProfile, user);
}

export function withQueuedPush(push: PushDto) {
  return layered().reduce(applyToPush, push);
}

export function withQueuedWeeklyEmail(email: EmailDto) {
  return layered().reduce(applyToWeeklyEmail, email);
}

function applyToListCaches(queryClient: QueryClient, entry: IQueuedChange) {
  const { change } = entry;
  if (!("listId" in change)) return;

  editCachedData<ShoppingListDto>(
    queryClient,
    SHOPPING_LIST_QUERY_KEYS.byId(change.listId),
    (list) => applyToList(list, entry),
  );
  editCachedData<ShoppingListDto[]>(
    queryClient,
    SHOPPING_LIST_QUERY_KEYS.me,
    (lists) => lists && applyToLists(lists, entry),
  );
  editCachedData<ShoppingListItemDto[]>(
    queryClient,
    SHOPPING_LIST_QUERY_KEYS.myItems,
    (items) => items && applyToItems(items, entry),
  );
}

function applyToWatchlistCaches(
  queryClient: QueryClient,
  entry: IQueuedChange,
) {
  dropUnwatchedOffers(queryClient, entry);

  editCachedData<WatchlistItemDto[]>(
    queryClient,
    WATCHLIST_QUERY_KEYS.me,
    (watches) => watches && applyToWatchlist(watches, entry),
  );

  const byProduct = queryClient
    .getQueryCache()
    .findAll({ queryKey: [...WATCHLIST_QUERY_KEYS.all, "product"] });
  for (const query of byProduct) {
    const productApiId = String(query.queryKey[2]);
    editCachedData<WatchlistItemDto[]>(
      queryClient,
      query.queryKey,
      (watches) => watches && applyToWatchlist(watches, entry, productApiId),
    );
  }
}

// Only a new card may start the wallet from nothing; anything else on an unloaded wallet would show it empty.
function applyToCardCaches(queryClient: QueryClient, entry: IQueuedChange) {
  if (areaOf(entry.change) !== "cards") return;

  editCachedData<BellDto>(
    queryClient,
    NOTIFICATION_QUERY_KEYS.bell,
    (bell) =>
      bell && {
        ...bell,
        expiringCards: applyToExpiringCards(bell.expiringCards, entry),
      },
  );

  const startsWallet = isCreate(entry.change);
  editCachedData<DigitalCardDto[]>(
    queryClient,
    DIGITAL_CARD_QUERY_KEYS.me,
    (cards) =>
      cards || startsWallet ? applyToCards(cards ?? [], entry) : cards,
  );
}

// Writing a query marks it successful again, so only the queries a change is about are written.
function applyToFavoriteCache(queryClient: QueryClient, entry: IQueuedChange) {
  if (entry.change.kind !== "favoritesPut") return;

  editCachedData<FavoriteStoreDto[]>(
    queryClient,
    FAVORITE_STORE_QUERY_KEYS.all,
    (favorites) => favorites && applyToFavorites(favorites, entry),
  );
}

function applyToSettingsCaches(queryClient: QueryClient, entry: IQueuedChange) {
  switch (entry.change.kind) {
    case "profilePatch":
    case "pinnedStoresPut":
    case "pinnedPlacesPut":
      editCachedData<UserDto>(
        queryClient,
        USER_QUERY_KEYS.me,
        (user) => user && applyToProfile(user, entry),
      );
      return;
    case "pushHourPut":
      editCachedData<PushDto>(
        queryClient,
        PUSH_QUERY_KEYS.me,
        (push) => push && applyToPush(push, entry),
      );
      return;
    case "emailDayPut":
      editCachedData<EmailDto>(
        queryClient,
        WEEKLY_EMAIL_KEY,
        (email) => email && applyToWeeklyEmail(email, entry),
      );
      return;
  }
}

function applyToCaches(queryClient: QueryClient, entry: IQueuedChange) {
  applyToListCaches(queryClient, entry);
  applyToWatchlistCaches(queryClient, entry);
  applyToCardCaches(queryClient, entry);
  applyToFavoriteCache(queryClient, entry);
  applyToSettingsCaches(queryClient, entry);
}

/** The optimistic edit; a later fetch layers the same change again, which changes nothing. */
export async function applyChangeToCache(
  queryClient: QueryClient,
  entry: IQueuedChange,
  identity: string,
) {
  const roots = queryRootsOf(areaOf(entry.change));
  // A fetch started before this change would answer without it.
  await Promise.all(
    roots.map((queryKey) => queryClient.cancelQueries({ queryKey })),
  );
  // A sign-out while waiting purged this account's cache; its change must not reach the next one's.
  if (getCacheIdentity() !== identity) return;

  applyToCaches(queryClient, entry);
}

/** A refused edit or delete may still sit in the saved snapshot, applied before the server refused it. */
function refetchRefusedEdits(queryClient: QueryClient) {
  const refused = getQueuedChanges().filter(
    (entry) => entry.status === "failed" && !isCreate(entry.change),
  );
  const areas = new Set(refused.map((entry) => areaOf(entry.change)));

  for (const queryKey of [...areas].flatMap(queryRootsOf)) {
    void queryClient.invalidateQueries({ queryKey });
  }
}

/** At start: the snapshot is saved at most once a second, so it can predate the last queued change. */
export async function layerQueueOnCache(queryClient: QueryClient) {
  await queueReady();
  for (const entry of layered()) {
    applyToCaches(queryClient, entry);
  }
  refetchRefusedEdits(queryClient);
}
