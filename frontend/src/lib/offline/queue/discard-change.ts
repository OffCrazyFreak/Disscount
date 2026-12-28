import type { QueryClient } from "@tanstack/react-query";

import { DIGITAL_CARD_QUERY_KEYS } from "@/lib/api/digital-cards/keys";
import { editCachedData } from "@/lib/offline/queue/cache/edit-cached-data";
import { discardPhotosOfRefusedSave } from "@/lib/offline/card-photos/card-photo-outbox";
import { SHOPPING_LIST_QUERY_KEYS } from "@/lib/api/shopping-lists/keys";
import type {
  DigitalCardDto,
  ShoppingListDto,
  ShoppingListItemDto,
} from "@/lib/api/types";
import { queryRootsOf } from "@/lib/offline/queue/cache/area-query-keys";
import {
  areaOf,
  isCreate,
  subjectOf,
  type IQueuedChange,
} from "@/lib/offline/queue/queued-change";
import {
  finishQueuedChange,
  readQueuedChanges,
} from "@/lib/offline/queue/queue-store";
import {
  getQueuedChanges,
  markDiscarded,
  removeFromQueueState,
} from "@/lib/offline/queue/queue-state";

// A watch PUT may only change the threshold of a watch the server has, so it never counts as a create here.
function isSureCreate(entry: IQueuedChange) {
  return isCreate(entry.change) && entry.change.kind !== "watchPut";
}

/** A discarded create takes the later changes to the same row with it, since they would refer to nothing. */
async function changesToDrop(entry: IQueuedChange): Promise<IQueuedChange[]> {
  if (!isSureCreate(entry)) return [entry];

  const subject = subjectOf(entry.change);
  const isListCreate = entry.change.kind === "listPut";

  // From disk for another tab's changes, and from this tab's state for ones whose first write still waits.
  const known = new Map<string, IQueuedChange>();
  for (const other of getQueuedChanges()) known.set(other.id, other);
  for (const other of await readQueuedChanges(entry.identity)) {
    known.set(other.id, other);
  }

  const later = [...known.values()].filter(
    (other) =>
      other.id !== entry.id &&
      other.identity === entry.identity &&
      other.order > entry.order &&
      (isListCreate
        ? other.lane === entry.lane
        : subjectOf(other.change) === subject),
  );

  // A later save of the same card or list can still create it, so it and what follows stay.
  const isRevived = later.some(
    ({ status, change }) =>
      status === "pending" &&
      (change.kind === "cardPut" || change.kind === "listPut") &&
      subjectOf(change) === subject,
  );

  return isRevived ? [entry] : [entry, ...later];
}

function removeCreatedRow(queryClient: QueryClient, entry: IQueuedChange) {
  const { change } = entry;

  if (change.kind === "listPut") {
    queryClient.removeQueries({
      queryKey: SHOPPING_LIST_QUERY_KEYS.byId(change.listId),
      exact: true,
    });
    editCachedData<ShoppingListDto[]>(
      queryClient,
      SHOPPING_LIST_QUERY_KEYS.me,
      (lists) => lists?.filter((list) => list.id !== change.listId),
    );
    editCachedData<ShoppingListItemDto[]>(
      queryClient,
      SHOPPING_LIST_QUERY_KEYS.myItems,
      (items) => items?.filter((item) => item.shoppingListId !== change.listId),
    );
    return;
  }

  if (change.kind === "cardPut") {
    editCachedData<DigitalCardDto[]>(
      queryClient,
      DIGITAL_CARD_QUERY_KEYS.me,
      (cards) => cards?.filter((card) => card.id !== change.cardId),
    );
    return;
  }

  if (change.kind === "itemPut") {
    editCachedData<ShoppingListDto>(
      queryClient,
      SHOPPING_LIST_QUERY_KEYS.byId(change.listId),
      (list) =>
        list && {
          ...list,
          items: list.items.filter((item) => item.id !== change.itemId),
        },
    );
    // The lists overview keeps each list's items too, for its progress count.
    editCachedData<ShoppingListDto[]>(
      queryClient,
      SHOPPING_LIST_QUERY_KEYS.me,
      (lists) =>
        lists?.map((list) =>
          list.id === change.listId
            ? {
                ...list,
                items: list.items.filter((item) => item.id !== change.itemId),
              }
            : list,
        ),
    );
    editCachedData<ShoppingListItemDto[]>(
      queryClient,
      SHOPPING_LIST_QUERY_KEYS.myItems,
      (items) => items?.filter((item) => item.id !== change.itemId),
    );
  }
}

/** An edit or delete has no saved original to roll back to, so offline it stays on screen until the next fetch. */
export async function discardQueuedChange(
  queryClient: QueryClient,
  entry: IQueuedChange,
): Promise<void> {
  const dropped: IQueuedChange[] = [];
  for (const change of await changesToDrop(entry)) {
    const result = await finishQueuedChange(change, "refused");
    if (result === "sent") {
      if (change.id === entry.id) return;
      continue;
    }
    dropped.push(change);
    markDiscarded(change.id);
    removeFromQueueState(change.id);
  }

  rollbackLocalChange(queryClient, entry);
  // Photos picked with a discarded card save would otherwise land on the card without the save.
  for (const { change } of dropped) {
    if (change.kind !== "cardPut") continue;
    await discardPhotosOfRefusedSave(change.cardId, change.submitId).catch(
      () => undefined,
    );
  }
}

export function rollbackLocalChange(
  queryClient: QueryClient,
  entry: IQueuedChange,
) {
  const isRevivable = getQueuedChanges().some(
    ({ change, identity }) =>
      identity === entry.identity &&
      (change.kind === "cardPut" || change.kind === "listPut") &&
      subjectOf(change) === subjectOf(entry.change),
  );
  if (isSureCreate(entry) && !isRevivable) {
    removeCreatedRow(queryClient, entry);
  }
  for (const queryKey of queryRootsOf(areaOf(entry.change))) {
    void queryClient.invalidateQueries({ queryKey });
  }
}
