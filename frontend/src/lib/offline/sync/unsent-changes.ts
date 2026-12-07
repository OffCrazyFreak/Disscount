import type { QueryClient } from "@tanstack/react-query";

import { countQueuedCardPhotos } from "@/lib/offline/card-photos/card-photo-outbox";
import {
  getQueuedChanges,
  refreshQueuedChanges,
} from "@/lib/offline/list-queue/queue-state";
import { isOfflineMutationKey } from "@/lib/offline/writes/offline-mutation-keys";

/** Card writes not yet answered, paused or in flight; list and watchlist changes wait in their own queue. */
export function countWaitingCardWrites(queryClient: QueryClient): number {
  return queryClient.getMutationCache().findAll({
    predicate: (mutation) =>
      isOfflineMutationKey(mutation.options.mutationKey) &&
      mutation.state.status === "pending",
  }).length;
}

// A request that never answers must not keep the sign-out question busy; the recount after it decides.
const CARD_WRITES_LAND_MS = 15_000;

function countCardWritesInFlight(queryClient: QueryClient): number {
  return queryClient.getMutationCache().findAll({
    predicate: (mutation) =>
      isOfflineMutationKey(mutation.options.mutationKey) &&
      mutation.state.status === "pending" &&
      !mutation.state.isPaused,
  }).length;
}

/** Resolves once no card write is on its way, so a save that is about to finish is not counted as unsent. */
export function whenCardWritesLand(queryClient: QueryClient): Promise<void> {
  if (countCardWritesInFlight(queryClient) === 0) return Promise.resolve();

  return new Promise((resolve) => {
    const cache = queryClient.getMutationCache();
    const timer = setTimeout(done, CARD_WRITES_LAND_MS);
    const unsubscribe = cache.subscribe(() => {
      if (countCardWritesInFlight(queryClient) === 0) done();
    });

    function done() {
      clearTimeout(timer);
      unsubscribe();
      resolve();
    }
  });
}

/** Everything sign-out would delete, refused list changes and waiting card photos included. */
export async function countUnsentChanges(
  queryClient: QueryClient,
): Promise<number> {
  const photos = await countQueuedCardPhotos();
  // Read from disk last, so a queue not loaded yet or filled by another tab meanwhile is not taken for empty.
  await refreshQueuedChanges();

  return (
    getQueuedChanges().length + countWaitingCardWrites(queryClient) + photos
  );
}
