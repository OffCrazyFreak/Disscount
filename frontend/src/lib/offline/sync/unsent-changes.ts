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
