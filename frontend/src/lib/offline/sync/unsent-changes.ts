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
      mutation.state.isPaused,
  }).length;
}

/** Everything sign-out would delete, refused list changes and waiting card photos included. */
export async function countUnsentChanges(
  queryClient: QueryClient,
): Promise<number> {
  // Read from disk, so a queue not loaded yet or filled by another tab is not taken for empty.
  await refreshQueuedChanges();
  const photos = await countQueuedCardPhotos();

  return (
    getQueuedChanges().length + countWaitingCardWrites(queryClient) + photos
  );
}
