import type { QueryClient } from "@tanstack/react-query";

import { MAX_SHOPPING_LIST_ITEM_AMOUNT } from "@/constants/shopping-list";
import { findMergeTarget } from "@/lib/api/shopping-lists/item-merge";
import { SHOPPING_LIST_QUERY_KEYS } from "@/lib/api/shopping-lists/keys";
import { WATCHLIST_QUERY_KEYS } from "@/lib/api/watchlist/keys";
import type {
  ShoppingListDto,
  ShoppingListItemDto,
  ShoppingListItemPatchRequest,
  ShoppingListItemRequest,
  ShoppingListPatchRequest,
  ShoppingListRequest,
  WatchlistItemDto,
  WatchlistItemRequest,
} from "@/lib/api/types";
import { queueChange } from "@/lib/offline/queue/queue-change";
import type { IQueuedChange } from "@/lib/offline/queue/queued-change";

export interface IAddedItem {
  itemId: string;
  /** True when the add raised the amount of a row already on the list. */
  merged: boolean;
  entry: IQueuedChange;
}

export interface ICreatedList {
  listId: string;
  entry: IQueuedChange;
}

function cachedItems(queryClient: QueryClient, listId: string) {
  return (
    queryClient.getQueryData<ShoppingListDto>(
      SHOPPING_LIST_QUERY_KEYS.byId(listId),
    )?.items ??
    queryClient
      .getQueryData<ShoppingListDto[]>(SHOPPING_LIST_QUERY_KEYS.me)
      ?.find((list) => list.id === listId)?.items
  );
}

function cachedWatches(queryClient: QueryClient, productApiId: string) {
  return [
    ...(queryClient.getQueryData<WatchlistItemDto[]>(
      WATCHLIST_QUERY_KEYS.byProduct(productApiId),
    ) ?? []),
    ...(queryClient.getQueryData<WatchlistItemDto[]>(WATCHLIST_QUERY_KEYS.me) ??
      []),
  ];
}

const CARRIED_FIELDS = [
  "brand",
  "quantity",
  "unit",
  "chainCode",
  "avgPrice",
  "storePrice",
] as const;

/** What the server's old merge wrote: the amount, a product taking over a plain row, and every detail sent. */
function mergePatch(
  existing: ShoppingListItemDto,
  data: ShoppingListItemRequest,
): ShoppingListItemPatchRequest {
  const patch: ShoppingListItemPatchRequest = {
    amount: Math.min(
      existing.amount + data.amount,
      MAX_SHOPPING_LIST_ITEM_AMOUNT,
    ),
  };
  if (data.ean) {
    patch.ean = data.ean;
    patch.name = data.name;
  }
  for (const field of CARRIED_FIELDS) {
    const value = data[field];
    if (value !== undefined && value !== null)
      Object.assign(patch, { [field]: value });
  }
  return patch;
}

/** Every list and watchlist change goes through the queue, online too, so there is one path to test. */
export function listChanges(queryClient: QueryClient) {
  return {
    async createList(data: ShoppingListRequest): Promise<ICreatedList> {
      const listId = crypto.randomUUID();
      const entry = await queueChange(queryClient, {
        kind: "listPut",
        listId,
        data,
        isNew: true,
      });
      return { listId, entry };
    },

    updateList(listId: string, data: ShoppingListRequest) {
      return queueChange(queryClient, { kind: "listPut", listId, data });
    },

    /** Only the sent fields change, so it never carries a stale title over another device's rename. */
    patchList(listId: string, data: ShoppingListPatchRequest) {
      return queueChange(queryClient, { kind: "listPatch", listId, data });
    },

    async deleteList(listId: string) {
      await queueChange(queryClient, { kind: "listDelete", listId });
    },

    /** A product already on the list gets its amount raised, as the server's old merge did. */
    async addItem(
      listId: string,
      data: ShoppingListItemRequest,
    ): Promise<IAddedItem> {
      const existing = findMergeTarget(cachedItems(queryClient, listId), data);

      if (existing) {
        const entry = await queueChange(queryClient, {
          kind: "itemPatch",
          listId,
          itemId: existing.id,
          data: mergePatch(existing, data),
        });
        return { itemId: existing.id, merged: true, entry };
      }

      const itemId = crypto.randomUUID();
      const entry = await queueChange(queryClient, {
        kind: "itemPut",
        listId,
        itemId,
        data,
      });
      return { itemId, merged: false, entry };
    },

    async updateItem(
      listId: string,
      itemId: string,
      data: ShoppingListItemPatchRequest,
    ) {
      await queueChange(queryClient, {
        kind: "itemPatch",
        listId,
        itemId,
        data,
      });
    },

    async deleteItem(listId: string, itemId: string) {
      await queueChange(queryClient, { kind: "itemDelete", listId, itemId });
    },

    /** Reuses the id of the same product and type, so a change of threshold updates that row. */
    saveWatch(data: WatchlistItemRequest) {
      const existing = cachedWatches(queryClient, data.productApiId).find(
        (watch) =>
          watch.productApiId === data.productApiId &&
          watch.watchType === data.watchType,
      );
      const watchId = existing?.id ?? crypto.randomUUID();
      return queueChange(queryClient, { kind: "watchPut", watchId, data });
    },

    async removeWatch(watchId: string) {
      await queueChange(queryClient, { kind: "watchDelete", watchId });
    },
  };
}
