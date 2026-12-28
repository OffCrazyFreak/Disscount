import { RefObject } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { withBrowserSentry } from "@/lib/sentry/browser/browser-sentry";

import { usePathname, useRouter } from "@/i18n/navigation";
import { isProtectedRoute } from "@/constants/auth/protected-routes";
import { stopPushHere } from "@/lib/push/stop-push-here";
import { signOutOrDefer } from "@/lib/auth/account/pending-sign-out";
import {
  getCacheIdentity,
  setCacheIdentity,
} from "@/lib/offline/cache/cache-identity";
import { purgeOfflineCache } from "@/lib/offline/cache/purge";
import { deleteQueueForIdentity } from "@/lib/offline/queue/queue-store";
import { removeFormDraftsFor } from "@/utils/browser/storage/drafts";

export function useLogout(
  cacheIdentityRef: RefObject<string | null>,
  forgetAccount: () => void,
) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();

  return async function logout() {
    // Read before the request: its answer can move the identity to anonymous first.
    const leavingIdentity = getCacheIdentity();
    // Side by side, so a sign-in in another tab meanwhile is never the session that ends.
    const stoppingPush = stopPushHere();
    await signOutOrDefer();
    await stoppingPush;

    withBrowserSentry((sentry) => sentry.setUser(null));
    forgetAccount();
    await purgeOfflineCache(queryClient, leavingIdentity);
    // A sign-out the person chose: the dialog before it already offered to send these first.
    await deleteQueueForIdentity(leavingIdentity).catch((error: unknown) =>
      console.error("Failed to drop the unsent list changes", error),
    );
    // Cleared with the data, or the device reads as unverified offline and shows empty pages.
    setCacheIdentity(null);
    cacheIdentityRef.current = null;
    // Again after the purge, because a form unmounted by sign-out flushes its draft during it.
    removeFormDraftsFor(leavingIdentity);
    // Staying on a protected route signed out would just show a login gate.
    if (isProtectedRoute(pathname)) router.push("/");
  };
}
