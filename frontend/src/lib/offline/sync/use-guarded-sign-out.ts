"use client";

import { useQueryClient } from "@tanstack/react-query";

import { refreshQueuedChanges } from "@/lib/offline/list-queue/queue-state";
import { askBeforeSignOut } from "@/lib/offline/sync/sync-ui-store";
import { countUnsentChanges } from "@/lib/offline/sync/unsent-changes";

/** Signs out at once when nothing is unsent, or asks first through the sign-out dialog. */
export function useGuardedSignOut(signOut: () => Promise<void>) {
  const queryClient = useQueryClient();

  return async function requestSignOut() {
    // Read from disk, so a queue not loaded yet or filled by another tab is not taken for empty.
    await refreshQueuedChanges();
    if (countUnsentChanges(queryClient) === 0) {
      void signOut();
      return;
    }
    askBeforeSignOut(signOut);
  };
}
