import type {
  DigitalCardRequest,
  ShoppingListItemPatchRequest,
  ShoppingListItemRequest,
  ShoppingListPatchRequest,
  ShoppingListRequest,
  UserRequest,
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
  | { kind: "listPatch"; listId: string; data: ShoppingListPatchRequest }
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
  | {
      kind: "watchPut";
      watchId: string;
      deviceId?: string;
      data: WatchlistItemRequest;
    }
  | { kind: "watchDelete"; watchId: string; deviceId?: string }
  | {
      kind: "cardPut";
      cardId: string;
      data: DigitalCardRequest;
      isNew?: boolean;
      /** Ties the photos picked in the same form to this save. */
      submitId?: string;
    }
  | { kind: "cardDelete"; cardId: string }
  | { kind: "cardPin"; cardId: string; pinned: boolean }
  | { kind: "cardArchive"; cardId: string; archived: boolean }
  /** The whole list, as the server replaces it. */
  | { kind: "favoritesPut"; storeKeys: string[] }
  | SettingsChange;

export type SettingsChange =
  | { kind: "profilePatch"; data: UserRequest }
  | { kind: "pinnedStoresPut"; chainCodes: string[] }
  | { kind: "pinnedPlacesPut"; placeKeys: string[] }
  | { kind: "pushHourPut"; hour: number }
  | { kind: "emailDayPut"; day: number };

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

const WATCHLIST_LANE = "watchlist";
// One lane for every card, since a pin or archive must follow the save that creates the card.
const CARDS_LANE = "cards";

const FAVORITES_LANE = "favorites";

export type ChangeArea =
  "lists" | "watchlist" | "cards" | "favorites" | "settings";

export function isSettingsChange(
  change: OfflineChange,
): change is SettingsChange {
  switch (change.kind) {
    case "profilePatch":
    case "pinnedStoresPut":
    case "pinnedPlacesPut":
    case "pushHourPut":
    case "emailDayPut":
      return true;
    default:
      return false;
  }
}

/** Which screens and caches a change belongs to. */
export function areaOf(change: OfflineChange): ChangeArea {
  if ("listId" in change) return "lists";
  if (change.kind === "favoritesPut") return "favorites";
  if (isSettingsChange(change)) return "settings";
  return "cardId" in change ? "cards" : "watchlist";
}

export function laneOf(change: OfflineChange): string {
  if ("listId" in change) return `list:${change.listId}`;
  if (change.kind === "favoritesPut") return FAVORITES_LANE;
  // One lane each, so a setting that keeps failing does not hold back the others.
  if (isSettingsChange(change)) return `settings:${change.kind}`;
  return "cardId" in change ? CARDS_LANE : WATCHLIST_LANE;
}

/** The row a change is about, which its later changes share. */
export function subjectOf(change: OfflineChange): string {
  switch (change.kind) {
    case "listPut":
    case "listPatch":
    case "listDelete":
      return change.listId;
    case "itemPut":
    case "itemPatch":
    case "itemDelete":
      return change.itemId;
    case "watchPut":
    case "watchDelete":
      return change.watchId;
    case "cardPut":
    case "cardDelete":
    case "cardPin":
    case "cardArchive":
      return change.cardId;
    case "favoritesPut":
      return FAVORITES_LANE;
    case "profilePatch":
    case "pinnedStoresPut":
    case "pinnedPlacesPut":
    case "pushHourPut":
    case "emailDayPut":
      return change.kind;
  }
}

/** A watch PUT counts, as it cannot tell a new watch from a new threshold. */
export function isCreate(change: OfflineChange) {
  return (
    (change.kind === "listPut" && change.isNew === true) ||
    change.kind === "itemPut" ||
    change.kind === "watchPut" ||
    (change.kind === "cardPut" && change.isNew === true)
  );
}

export function isDelete(change: OfflineChange) {
  return (
    change.kind === "listDelete" ||
    change.kind === "itemDelete" ||
    change.kind === "watchDelete" ||
    change.kind === "cardDelete"
  );
}

/** Sorts as made: zero-padded time, then a counter for changes made in the same millisecond. */
export function orderAt(millis: number, counter: number) {
  return `${String(millis).padStart(15, "0")}:${String(counter).padStart(6, "0")}`;
}
