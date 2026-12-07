"use client";

import { useQueryClient } from "@tanstack/react-query";

import { getCacheIdentity } from "@/lib/offline/cache/cache-identity";
import { askBeforeSignOut } from "@/lib/offline/sync/sync-ui-store";
import { countUnsentChanges } from "@/lib/offline/sync/unsent-changes";

/** Signs out at once when nothing is unsent, or asks first through the sign-out dialog. */
export function useGuardedSignOut(signOut: () => Promise<void>) {
  const queryClient = useQueryClient();

  return async function requestSignOut() {
    const askedFor = getCacheIdentity();
    const unsentCount = await countUnsentChanges(queryClient);
    // Another account took over while counting, so this sign-out and its count are stale.
    if (getCacheIdentity() !== askedFor) return;

    if (unsentCount === 0) {
      void signOut();
      return;
    }
    askBeforeSignOut(signOut, unsentCount);
  };
}
