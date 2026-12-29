import { RefObject } from "react";
import { QueryClient } from "@tanstack/react-query";

import { closeShownMessages } from "@/lib/push/browser-subscription";
import { purgeOfflineCache } from "@/lib/offline/cache/purge";
import {
  ANONYMOUS_IDENTITY,
  setCacheIdentity,
  toCacheIdentity,
} from "@/lib/offline/cache/cache-identity";
import { deleteQueueExceptFor } from "@/lib/offline/queue/queue-store";
import { adoptGuestFormDrafts } from "@/utils/browser/storage/drafts";

/** A failed lookup is not a sign-out, the rule the cache purge follows too. */
export function isUnverifiedAccount(
  isSignedIn: boolean,
  isSessionPending: boolean,
  sessionError: unknown,
  cacheIdentity: string,
): boolean {
  return (
    !isSignedIn &&
    !isSessionPending &&
    !!sessionError &&
    cacheIdentity !== ANONYMOUS_IDENTITY
  );
}

export function syncCacheIdentity(
  queryClient: QueryClient,
  cacheIdentityRef: RefObject<string | null>,
  identity: string | null,
  sessionError: unknown,
) {
  // Only on an identity change: anonymous purges drop offline writes, and a failed lookup is no logout.
  if (sessionError || identity === cacheIdentityRef.current) return;

  if (cacheIdentityRef.current && identity) {
    void closeShownMessages().catch(() => undefined);
  }

  // Before the purge, which would delete the guest's drafts as the departing identity's.
  if (cacheIdentityRef.current === null && identity !== null) {
    adoptGuestFormDrafts(identity);
  }

  // The departing identity, as setCacheIdentity runs first and a later lookup would name the arriving one.
  void purgeOfflineCache(
    queryClient,
    toCacheIdentity(cacheIdentityRef.current),
  );
  setCacheIdentity(identity);
  cacheIdentityRef.current = identity;

  // An ended session keeps its unsent list changes for the same account's return; another account drops them.
  if (identity !== null) void deleteQueueExceptFor(identity);
}
