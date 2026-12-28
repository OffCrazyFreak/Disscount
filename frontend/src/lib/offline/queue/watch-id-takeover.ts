import type { QueryClient } from "@tanstack/react-query";

import { WATCHLIST_QUERY_KEYS } from "@/lib/api/watchlist/keys";
import type { WatchlistItemDto } from "@/lib/api/types";
import type {
  IQueuedChange,
  OfflineChange,
} from "@/lib/offline/queue/queued-change";
import {
  readQueuedChanges,
  updateQueuedChange,
} from "@/lib/offline/queue/queue-store";
import { refreshQueuedChanges } from "@/lib/offline/queue/queue-state";

import { isCurrentQueueOwner } from "./sending/unverified-session";
import { keptWatchId, rememberWatch } from "./sending/watch-aliases";

/** The id the server kept for a watch this device made, or the change as it is. */
export function withKeptWatchId(
  change: OfflineChange,
  identity: string,
): OfflineChange {
  if (change.kind !== "watchPut" && change.kind !== "watchDelete") {
    return change;
  }
  const kept = keptWatchId(identity, change.watchId);
  return renameWatch(change, change.watchId, kept);
}

export function renameWatch(
  change: OfflineChange,
  fromId: string,
  toId: string,
): OfflineChange {
  if (fromId === toId) return change;
  if (change.kind === "watchDelete" && change.watchId === fromId)
    return { ...change, deviceId: change.deviceId ?? fromId, watchId: toId };
  return change.kind === "watchPut" && change.watchId === fromId
    ? { ...change, watchId: toId }
    : change;
}

function renameInList(
  watches: WatchlistItemDto[],
  fromId: string,
  toId: string,
) {
  const renamed = watches.map((watch) =>
    watch.id === fromId ? { ...watch, id: toId } : watch,
  );
  return renamed.filter(
    (watch, index) => renamed.findIndex((w) => w.id === watch.id) === index,
  );
}

/** At once, because the server forgets the id it was sent: a later resend under it would create the watch again. */
export async function takeOverWatchId(
  queryClient: QueryClient,
  identity: string,
  fromId: string,
  toId: string,
) {
  if (!isCurrentQueueOwner(identity)) return false;
  rememberWatch(identity, fromId, toId);
  const waiting = (await readQueuedChanges(identity)).filter(
    (entry) => renameWatch(entry.change, fromId, toId) !== entry.change,
  );
  await Promise.all(
    waiting.map((entry) =>
      updateQueuedChange(entry.id, (stored: IQueuedChange) => ({
        ...stored,
        change: renameWatch(stored.change, fromId, toId),
      })),
    ),
  );
  await refreshQueuedChanges();
  if (!isCurrentQueueOwner(identity)) return false;

  queryClient.setQueriesData<WatchlistItemDto[] | undefined>(
    { queryKey: WATCHLIST_QUERY_KEYS.all },
    (watches) =>
      Array.isArray(watches) ? renameInList(watches, fromId, toId) : watches,
  );
  return true;
}
