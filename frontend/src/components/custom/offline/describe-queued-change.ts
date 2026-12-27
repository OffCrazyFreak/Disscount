import type { QueryClient } from "@tanstack/react-query";

import { DIGITAL_CARD_QUERY_KEYS } from "@/lib/api/digital-cards/keys";
import { SHOPPING_LIST_QUERY_KEYS } from "@/lib/api/shopping-lists/keys";
import { WATCHLIST_QUERY_KEYS } from "@/lib/api/watchlist/keys";
import type {
  DigitalCardDto,
  ShoppingListDto,
  ShoppingListItemDto,
  ShoppingListPatchRequest,
  WatchlistItemDto,
} from "@/lib/api/types";
import {
  isSettingsChange,
  type OfflineChange,
  type SettingsChange,
} from "@/lib/offline/queue/queued-change";

function listPatchAction(data: ShoppingListPatchRequest): QueuedChangeAction {
  if (data.aisleOrder !== undefined) return "listReordered";

  return data.linkAccess === undefined ? "listRenamed" : "listShared";
}

export type QueuedChangeAction =
  | "listCreated"
  | "listRenamed"
  | "listReordered"
  | "listShared"
  | "listDeleted"
  | "itemAdded"
  | "itemChecked"
  | "itemUnchecked"
  | "itemChanged"
  | "itemRemoved"
  | "watchSaved"
  | "watchRemoved"
  | "cardCreated"
  | "cardChanged"
  | "cardDeleted"
  | "cardPinned"
  | "cardUnpinned"
  | "cardArchived"
  | "cardUnarchived"
  | "favoritesChanged"
  | "profileChanged"
  | "storesChanged"
  | "placesChanged"
  | "pushHourChanged"
  | "emailDayChanged";

export interface IQueuedChangeDescription {
  action: QueuedChangeAction;
  /** Undefined when this device never loaded the row, so the sheet falls back to a generic word. */
  name?: string;
  amount?: number;
  /** The list a list or item change belongs to; undefined for a watch. */
  listTitle?: string;
}

function cachedList(queryClient: QueryClient, listId: string) {
  return (
    queryClient.getQueryData<ShoppingListDto>(
      SHOPPING_LIST_QUERY_KEYS.byId(listId),
    ) ??
    queryClient
      .getQueryData<ShoppingListDto[]>(SHOPPING_LIST_QUERY_KEYS.me)
      ?.find((list) => list.id === listId)
  );
}

function cachedItemName(
  queryClient: QueryClient,
  listId: string,
  itemId: string,
) {
  const inList = cachedList(queryClient, listId)?.items.find(
    (item) => item.id === itemId,
  );
  const inAllItems = queryClient
    .getQueryData<ShoppingListItemDto[]>(SHOPPING_LIST_QUERY_KEYS.myItems)
    ?.find((item) => item.id === itemId);
  return (inList ?? inAllItems)?.name;
}

/** Any saved product query that holds this product under its EAN, since watches store only the EAN. */
function cachedProductName(queryClient: QueryClient, ean: string) {
  for (const query of queryClient.getQueryCache().findAll({
    queryKey: ["cijene"],
  })) {
    const data = query.state.data as { ean?: unknown; name?: unknown } | null;
    if (data?.ean === ean && typeof data.name === "string") return data.name;
  }
  return undefined;
}

function cachedWatchProductName(queryClient: QueryClient, watchId: string) {
  const watch = queryClient
    .getQueryData<WatchlistItemDto[]>(WATCHLIST_QUERY_KEYS.me)
    ?.find((item) => item.id === watchId);
  return watch && cachedProductName(queryClient, watch.productApiId);
}

function cachedCardName(queryClient: QueryClient, cardId: string) {
  return queryClient
    .getQueryData<DigitalCardDto[]>(DIGITAL_CARD_QUERY_KEYS.me)
    ?.find((card) => card.id === cardId)?.cardName;
}

type CardChange = Extract<OfflineChange, { cardId: string }>;

function describeCardChange(
  queryClient: QueryClient,
  change: CardChange,
): IQueuedChangeDescription {
  if (change.kind === "cardPut") {
    return {
      action: change.isNew ? "cardCreated" : "cardChanged",
      name: change.data.cardName,
    };
  }

  const name = cachedCardName(queryClient, change.cardId);
  switch (change.kind) {
    case "cardDelete":
      return { action: "cardDeleted", name };
    case "cardPin":
      return { action: change.pinned ? "cardPinned" : "cardUnpinned", name };
    case "cardArchive":
      return {
        action: change.archived ? "cardArchived" : "cardUnarchived",
        name,
      };
  }
}

function itemPatchAction(isChecked: boolean | undefined): QueuedChangeAction {
  if (isChecked === true) return "itemChecked";
  if (isChecked === false) return "itemUnchecked";
  return "itemChanged";
}

const SETTINGS_ACTIONS: Record<SettingsChange["kind"], QueuedChangeAction> = {
  profilePatch: "profileChanged",
  pinnedStoresPut: "storesChanged",
  pinnedPlacesPut: "placesChanged",
  pushHourPut: "pushHourChanged",
  emailDayPut: "emailDayChanged",
};

export function describeQueuedChange(
  queryClient: QueryClient,
  change: OfflineChange,
): IQueuedChangeDescription {
  if (isSettingsChange(change))
    return { action: SETTINGS_ACTIONS[change.kind] };

  const listTitle =
    "listId" in change
      ? (cachedList(queryClient, change.listId)?.title ??
        (change.kind === "listPut" ? change.data.title : undefined))
      : undefined;

  switch (change.kind) {
    case "listPut":
      return {
        action: change.isNew ? "listCreated" : "listRenamed",
        name: change.data.title,
      };
    case "listPatch":
      return {
        action: listPatchAction(change.data),
        name: change.data.title ?? listTitle,
      };
    case "listDelete":
      return { action: "listDeleted", name: listTitle };
    case "itemPut":
      return {
        action: "itemAdded",
        name: change.data.name,
        amount: change.data.amount,
        listTitle,
      };
    case "itemPatch":
      return {
        action: itemPatchAction(change.data.isChecked),
        name:
          change.data.name ??
          cachedItemName(queryClient, change.listId, change.itemId),
        listTitle,
      };
    case "itemDelete":
      return {
        action: "itemRemoved",
        name: cachedItemName(queryClient, change.listId, change.itemId),
        listTitle,
      };
    case "watchPut":
      return {
        action: "watchSaved",
        name: cachedProductName(queryClient, change.data.productApiId),
      };
    case "watchDelete":
      return {
        action: "watchRemoved",
        name: cachedWatchProductName(queryClient, change.watchId),
      };
    case "favoritesPut":
      return { action: "favoritesChanged" };
    default:
      return describeCardChange(queryClient, change);
  }
}
