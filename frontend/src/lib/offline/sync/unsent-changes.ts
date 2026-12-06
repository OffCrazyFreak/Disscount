import type { QueryClient } from "@tanstack/react-query";

import { getQueuedChanges } from "@/lib/offline/list-queue/queue-state";
import { isOfflineMutationKey } from "@/lib/offline/writes/offline-mutation-keys";

/** Card writes that still wait as paused mutations; list and watchlist changes wait in their own queue. */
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

/** What a sync can still send: refused list changes never go out again. */
export function countSendableChanges(queryClient: QueryClient): number {
  const waiting = getQueuedChanges().filter(
    (entry) => entry.status === "pending",
  );
  return waiting.length + countWaitingCardWrites(queryClient);
}
