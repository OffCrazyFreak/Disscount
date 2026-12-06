import type { QueryClient } from "@tanstack/react-query";

import { SHOPPING_LIST_QUERY_KEYS } from "@/lib/api/shopping-lists/keys";
import { WATCHLIST_QUERY_KEYS } from "@/lib/api/watchlist/keys";
import type {
  ShoppingListDto,
  ShoppingListItemDto,
  WatchlistItemDto,
} from "@/lib/api/types";
import {
  isCreate,
  subjectOf,
  type IQueuedChange,
} from "@/lib/offline/list-queue/queued-change";
import { deleteQueuedChange } from "@/lib/offline/list-queue/queue-store";
import {
  getQueuedChanges,
  removeFromQueueState,
} from "@/lib/offline/list-queue/queue-state";

/** A discarded create takes the later changes to the same row with it, since they would refer to nothing. */
function changesToDrop(entry: IQueuedChange): IQueuedChange[] {
  if (!isCreate(entry.change)) return [entry];

  const subject = subjectOf(entry.change);
  const isListCreate = entry.change.kind === "listPut";

  return getQueuedChanges().filter(
    (other) =>
      other.id === entry.id ||
      (other.order > entry.order &&
        (isListCreate
          ? other.lane === entry.lane
          : subjectOf(other.change) === subject)),
  );
}

function removeCreatedRow(queryClient: QueryClient, entry: IQueuedChange) {
  const { change } = entry;

  if (change.kind === "listPut") {
    queryClient.removeQueries({
      queryKey: SHOPPING_LIST_QUERY_KEYS.byId(change.listId),
      exact: true,
    });
    queryClient.setQueryData<ShoppingListDto[] | undefined>(
      SHOPPING_LIST_QUERY_KEYS.me,
      (lists) => lists?.filter((list) => list.id !== change.listId),
    );
    return;
  }

  if (change.kind === "itemPut") {
    queryClient.setQueryData<ShoppingListDto | undefined>(
      SHOPPING_LIST_QUERY_KEYS.byId(change.listId),
      (list) =>
        list && {
          ...list,
          items: list.items.filter((item) => item.id !== change.itemId),
        },
    );
    queryClient.setQueryData<ShoppingListItemDto[] | undefined>(
      SHOPPING_LIST_QUERY_KEYS.myItems,
      (items) => items?.filter((item) => item.id !== change.itemId),
    );
    return;
  }

  if (change.kind === "watchPut") {
    for (const query of queryClient
      .getQueryCache()
      .findAll({ queryKey: WATCHLIST_QUERY_KEYS.all })) {
      queryClient.setQueryData<WatchlistItemDto[] | undefined>(
        query.queryKey,
        (watches) =>
          Array.isArray(watches)
            ? watches.filter((watch) => watch.id !== change.watchId)
            : watches,
      );
    }
  }
}

/** An edit or delete has no saved original to roll back to, so offline it stays on screen until the next fetch. */
export async function discardQueuedChange(
  queryClient: QueryClient,
  entry: IQueuedChange,
): Promise<void> {
  const dropped = changesToDrop(entry);

  for (const change of dropped) {
    await deleteQueuedChange(change.id);
    removeFromQueueState(change.id);
  }

  if (isCreate(entry.change)) removeCreatedRow(queryClient, entry);

  const roots =
    "listId" in entry.change
      ? [SHOPPING_LIST_QUERY_KEYS.all, SHOPPING_LIST_QUERY_KEYS.itemsAll]
      : [WATCHLIST_QUERY_KEYS.all];
  for (const queryKey of roots) {
    void queryClient.invalidateQueries({ queryKey });
  }
}
