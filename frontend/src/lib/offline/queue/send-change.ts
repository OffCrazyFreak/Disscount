import {
  deleteShoppingList,
  deleteShoppingListItem,
  patchShoppingListItem,
  updateShoppingList,
  updateShoppingListItem,
} from "@/lib/api/shopping-lists/queries";
import {
  putWatchlistItem,
  removeFromWatchlist,
} from "@/lib/api/watchlist/queries";
import { ZodError } from "zod";

import { httpStatus } from "@/lib/offline/writes/failure-policy";
import { isNetworkFailure } from "@/lib/offline/writes/is-network-failure";
import {
  isDelete,
  type OfflineChange,
} from "@/lib/offline/queue/queued-change";

/** Resending cannot help: a refused body, lost access, a deleted list, a full quota. */
const REFUSED_STATUSES = new Set([400, 403, 404, 409, 413, 422]);

// A request that never answers would hold its list's lane; aborted, it counts as offline and is sent again later.
export const SEND_TIMEOUT_MS = 20_000;

export type SendOutcome =
  /** `watchId` is the row the server kept when the product was already watched under another id. */
  | { kind: "sent"; watchId?: string }
  /** No answer at all: wait for the next reconnect. */
  | { kind: "offline" }
  /** Signed out or another account here: keep everything for when this account is back. */
  | { kind: "signedOut" }
  | { kind: "retry"; error: unknown }
  | { kind: "refused"; error: unknown };

async function send(change: OfflineChange): Promise<string | undefined> {
  // Safari before 16 has no AbortSignal.timeout; there a hung request waits as before.
  const signal =
    typeof AbortSignal.timeout === "function"
      ? AbortSignal.timeout(SEND_TIMEOUT_MS)
      : undefined;

  switch (change.kind) {
    case "listPut":
      await updateShoppingList(change.listId, change.data, signal);
      return;
    case "listDelete":
      await deleteShoppingList(change.listId, signal);
      return;
    case "itemPut":
      await updateShoppingListItem(
        change.listId,
        change.itemId,
        change.data,
        signal,
      );
      return;
    case "itemPatch":
      await patchShoppingListItem(
        change.listId,
        change.itemId,
        change.data,
        signal,
      );
      return;
    case "itemDelete":
      await deleteShoppingListItem(change.listId, change.itemId, signal);
      return;
    case "watchPut":
      return (await putWatchlistItem(change.watchId, change.data, signal)).id;
    case "watchDelete":
      await removeFromWatchlist(change.watchId, signal);
      return;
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
  if (status !== undefined && REFUSED_STATUSES.has(status)) {
    return { kind: "refused", error };
  }

  return { kind: "retry", error };
}

export async function sendChange(change: OfflineChange): Promise<SendOutcome> {
  try {
    const keptId = await send(change);
    return change.kind === "watchPut" && keptId !== change.watchId
      ? { kind: "sent", watchId: keptId }
      : { kind: "sent" };
  } catch (error) {
    return classifyFailure(change, error);
  }
}
