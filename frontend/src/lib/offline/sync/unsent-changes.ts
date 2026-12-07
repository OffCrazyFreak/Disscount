import type { QueryClient } from "@tanstack/react-query";

import { getQueuedChanges } from "@/lib/offline/list-queue/queue-state";
import { isOfflineMutationKey } from "@/lib/offline/writes/offline-mutation-keys";

/** Card writes not yet answered, paused or in flight; list and watchlist changes wait in their own queue. */
export function countWaitingCardWrites(queryClient: QueryClient): number {
  return queryClient.getMutationCache().findAll({
    predicate: (mutation) =>
      isOfflineMutationKey(mutation.options.mutationKey) &&
      mutation.state.isPaused,
  }).length;
}

/** Refused list changes count too: sign-out deletes them with the rest. */
export function countUnsentChanges(queryClient: QueryClient): number {
  return getQueuedChanges().length + countWaitingCardWrites(queryClient);
}
