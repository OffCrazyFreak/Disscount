import type {
  ShoppingListItemPatchRequest,
  ShoppingListItemRequest,
  ShoppingListRequest,
  WatchlistItemRequest,
} from "@/lib/api/types";

/** Each is safe to send twice, because the server keeps the id the device made. */
export type OfflineChange =
  | {
      kind: "listPut";
      listId: string;
      data: ShoppingListRequest;
      /** Only a create may build the list from nothing; a rename of an uncached list must not. */
      isNew?: boolean;
    }
  | { kind: "listDelete"; listId: string }
  | {
      kind: "itemPut";
      listId: string;
      itemId: string;
      data: ShoppingListItemRequest;
    }
  | {
      kind: "itemPatch";
      listId: string;
      itemId: string;
      data: ShoppingListItemPatchRequest;
    }
  | { kind: "itemDelete"; listId: string; itemId: string }
  | { kind: "watchPut"; watchId: string; data: WatchlistItemRequest }
  | { kind: "watchDelete"; watchId: string };

export type QueuedChangeStatus = "pending" | "failed";

export interface IQueuedChange {
  /** Also the store key; a finished send deletes only this entry. */
  id: string;
  identity: string;
  /** Changes in one lane are sent one at a time, in the order they were made. */
  lane: string;
  /** Sorts as made: zero-padded time, then a counter for changes made in the same millisecond. */
  order: string;
  queuedAt: number;
  status: QueuedChangeStatus;
  change: OfflineChange;
}

export const WATCHLIST_LANE = "watchlist";

export type ChangeArea = "lists" | "watchlist";

/** Which screens and caches a change belongs to. */
export function areaOf(change: OfflineChange): ChangeArea {
  return "listId" in change ? "lists" : "watchlist";
}

export function laneOf(change: OfflineChange): string {
  return "listId" in change ? `list:${change.listId}` : WATCHLIST_LANE;
}

/** The list, item or watch whose row shows this change's chip. */
export function subjectOf(change: OfflineChange): string {
  switch (change.kind) {
    case "listPut":
    case "listDelete":
      return change.listId;
    case "itemPut":
    case "itemPatch":
    case "itemDelete":
      return change.itemId;
    case "watchPut":
    case "watchDelete":
      return change.watchId;
  }
}

/** A watch PUT counts, as it cannot tell a new watch from a new threshold; a refused threshold stays shown. */
export function isCreate(change: OfflineChange) {
  return (
    (change.kind === "listPut" && change.isNew === true) ||
    change.kind === "itemPut" ||
    change.kind === "watchPut"
  );
}

export function isDelete(change: OfflineChange) {
  return (
    change.kind === "listDelete" ||
    change.kind === "itemDelete" ||
    change.kind === "watchDelete"
  );
}
