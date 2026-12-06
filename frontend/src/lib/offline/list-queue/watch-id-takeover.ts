import type { QueryClient } from "@tanstack/react-query";

import { WATCHLIST_QUERY_KEYS } from "@/lib/api/watchlist/keys";
import type { WatchlistItemDto } from "@/lib/api/types";
import type {
  IQueuedChange,
  ListChange,
} from "@/lib/offline/list-queue/queued-change";
import {
  readQueuedChanges,
  updateQueuedChange,
} from "@/lib/offline/list-queue/queue-store";
import { refreshQueuedChanges } from "@/lib/offline/list-queue/queue-state";

// Remembered for the session, so a removal queued while the takeover ran still reaches the kept row.
const keptIds = new Map<string, string>();

/** The id the server kept for a watch this device made, or the change as it is. */
export function withKeptWatchId(change: ListChange): ListChange {
  if (change.kind !== "watchPut" && change.kind !== "watchDelete") {
    return change;
  }
  const kept = keptIds.get(change.watchId);
  return kept ? { ...change, watchId: kept } : change;
}

export function renameWatch(
  change: ListChange,
  fromId: string,
  toId: string,
): ListChange {
  return (change.kind === "watchPut" || change.kind === "watchDelete") &&
    change.watchId === fromId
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
  keptIds.set(fromId, toId);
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

  queryClient.setQueriesData<WatchlistItemDto[] | undefined>(
    { queryKey: WATCHLIST_QUERY_KEYS.all },
    (watches) =>
      Array.isArray(watches) ? renameInList(watches, fromId, toId) : watches,
  );
}
