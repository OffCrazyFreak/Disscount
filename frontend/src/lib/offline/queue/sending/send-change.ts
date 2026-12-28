import {
  skippedItemFields,
  type ISkippedItemFields,
} from "./skipped-item-fields";
import {
  deleteShoppingList,
  deleteShoppingListItem,
  patchShoppingListItem,
  patchShoppingList,
  updateShoppingList,
  updateShoppingListItem,
} from "@/lib/api/shopping-lists/queries";
import { updateFavoriteStores } from "@/lib/api/favorite-stores/queries";
import {
  putWatchlistItem,
  removeFromWatchlist,
} from "@/lib/api/watchlist/queries";
import {
  deleteDigitalCard,
  saveDigitalCard,
  setDigitalCardArchived,
  setDigitalCardPinned,
} from "@/lib/api/digital-cards/queries";
import { sendSettingsChange } from "@/lib/offline/queue/sending/send-settings-change";
import { sendSignal } from "@/lib/api/send-signal";
import { isLimitReached } from "@/lib/limits/limit-reached";
import { ZodError } from "zod";

import { httpStatus } from "@/lib/offline/writes/failure-policy";
import { isNetworkFailure } from "@/lib/offline/writes/is-network-failure";
import {
  areaOf,
  isDelete,
  type OfflineChange,
} from "@/lib/offline/queue/queued-change";

/** Resending cannot help: a refused body, lost access, a deleted list, a full quota. */
const REFUSED_STATUSES = new Set([400, 403, 404, 409, 413, 422]);

export type SendOutcome =
  /** `watchId` is the row the server kept when the product was already watched under another id. */
  | { kind: "sent"; watchId?: string; skipped?: ISkippedItemFields }
  /** No answer at all: wait for the next reconnect. */
  | { kind: "offline" }
  /** Signed out or another account here: keep everything for when this account is back. */
  | { kind: "signedOut" }
  | { kind: "retry"; error: unknown }
  | { kind: "refused"; error: unknown };

async function send(
  change: OfflineChange,
): Promise<string | ISkippedItemFields | undefined> {
  // A request that never answers would hold its list's lane.
  const signal = sendSignal();

  switch (change.kind) {
    case "listPut":
      await updateShoppingList(change.listId, change.data, signal);
      return;
    case "listPatch":
      await patchShoppingList(change.listId, change.data, signal);
      return;
    case "listDelete":
      await deleteShoppingList(change.listId, signal);
      return;
    case "itemPut":
      return skippedItemFields(
        change.data,
        await updateShoppingListItem(
          change.listId,
          change.itemId,
          change.data,
          signal,
        ),
      );
    case "itemPatch":
      return skippedItemFields(
        change.data,
        await patchShoppingListItem(
          change.listId,
          change.itemId,
          change.data,
          signal,
        ),
      );
    case "itemDelete":
      await deleteShoppingListItem(change.listId, change.itemId, signal);
      return;
    case "watchPut":
      return (await putWatchlistItem(change.watchId, change.data, signal)).id;
    case "watchDelete":
      await removeFromWatchlist(change.watchId, signal);
      return;
    case "cardPut":
      await saveDigitalCard(change.cardId, change.data, signal);
      return;
    case "cardDelete":
      await deleteDigitalCard(change.cardId, signal);
      return;
    case "cardPin":
      await setDigitalCardPinned(change.cardId, change.pinned, signal);
      return;
    case "cardArchive":
      await setDigitalCardArchived(change.cardId, change.archived, signal);
      return;
    case "favoritesPut":
      await updateFavoriteStores(
        { stores: change.storeKeys.map((storeKey) => ({ storeKey })) },
        signal,
      );
      return;
    default:
      await sendSettingsChange(change, signal);
  }
}

export function classifyFailure(
  change: OfflineChange,
  error: unknown,
): SendOutcome {
  if (isNetworkFailure(error)) return { kind: "offline" };
  // The server answered 2xx and stored it; only reading the answer failed.
  if (error instanceof ZodError) return { kind: "sent" };

  const status = httpStatus(error);
  // A delete whose row is already gone, or whose list went first, reached the state the user asked for.
  if (status === 404 && isDelete(change)) return { kind: "sent" };
  if (status === 401) return { kind: "signedOut" };
  // A card conflict other than the card limit means an earlier send of this same write already landed.
  if (status === 409 && areaOf(change) === "cards" && !isLimitReached(error)) {
    return { kind: "sent" };
  }
  if (status !== undefined && REFUSED_STATUSES.has(status)) {
    return { kind: "refused", error };
  }

  return { kind: "retry", error };
}

export async function sendChange(change: OfflineChange): Promise<SendOutcome> {
  try {
    const keptId = await send(change);
    if (typeof keptId === "object") return { kind: "sent", skipped: keptId };
    return change.kind === "watchPut" && keptId !== change.watchId
      ? { kind: "sent", watchId: keptId }
      : { kind: "sent" };
  } catch (error) {
    return classifyFailure(change, error);
  }
}
