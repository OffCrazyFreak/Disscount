import type { QueryClient } from "@tanstack/react-query";

import { SHOPPING_LIST_QUERY_KEYS } from "@/lib/api/shopping-lists/keys";
import { WATCHLIST_QUERY_KEYS } from "@/lib/api/watchlist/keys";
import type {
  ShoppingListDto,
  ShoppingListItemDto,
  WatchlistItemDto,
} from "@/lib/api/types";
import {
  applyToItems,
  applyToList,
  applyToLists,
  applyToWatchlist,
} from "@/lib/offline/list-queue/apply-change";
import {
  isDelete,
  type IQueuedChange,
} from "@/lib/offline/list-queue/queued-change";
import {
  getQueuedChanges,
  queueReady,
} from "@/lib/offline/list-queue/queue-state";

// A refused change stays layered, so its row keeps the red chip; a refused delete does not, as its row still exists.
function layered() {
  return getQueuedChanges().filter(
    (entry) => entry.status === "pending" || !isDelete(entry.change),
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

function applyToListCaches(queryClient: QueryClient, entry: IQueuedChange) {
  const { change } = entry;
  if (!("listId" in change)) return;

  queryClient.setQueryData<ShoppingListDto | undefined>(
    SHOPPING_LIST_QUERY_KEYS.byId(change.listId),
    (list) => applyToList(list, entry),
  );
  queryClient.setQueryData<ShoppingListDto[] | undefined>(
    SHOPPING_LIST_QUERY_KEYS.me,
    (lists) => lists && applyToLists(lists, entry),
  );
  queryClient.setQueryData<ShoppingListItemDto[] | undefined>(
    SHOPPING_LIST_QUERY_KEYS.myItems,
    (items) => items && applyToItems(items, entry),
  );
}

function applyToWatchlistCaches(
  queryClient: QueryClient,
  entry: IQueuedChange,
) {
  queryClient.setQueryData<WatchlistItemDto[] | undefined>(
    WATCHLIST_QUERY_KEYS.me,
    (watches) => watches && applyToWatchlist(watches, entry),
  );

  const byProduct = queryClient
    .getQueryCache()
    .findAll({ queryKey: [...WATCHLIST_QUERY_KEYS.all, "product"] });
  for (const query of byProduct) {
    const productApiId = String(query.queryKey[2]);
    queryClient.setQueryData<WatchlistItemDto[] | undefined>(
      query.queryKey,
      (watches) => watches && applyToWatchlist(watches, entry, productApiId),
    );
  }
}

/** The optimistic edit; a later fetch layers the same change again, which changes nothing. */
export async function applyChangeToCache(
  queryClient: QueryClient,
  entry: IQueuedChange,
) {
  const roots =
    "listId" in entry.change
      ? [SHOPPING_LIST_QUERY_KEYS.all, SHOPPING_LIST_QUERY_KEYS.itemsAll]
      : [WATCHLIST_QUERY_KEYS.all];
  // A fetch started before this change would answer without it.
  await Promise.all(
    roots.map((queryKey) => queryClient.cancelQueries({ queryKey })),
  );

  applyToListCaches(queryClient, entry);
  applyToWatchlistCaches(queryClient, entry);
}

/** At start: the snapshot is saved at most once a second, so it can predate the last queued change. */
export async function layerQueueOnCache(queryClient: QueryClient) {
  await queueReady();
  for (const entry of layered()) {
    applyToListCaches(queryClient, entry);
    applyToWatchlistCaches(queryClient, entry);
  }
}
