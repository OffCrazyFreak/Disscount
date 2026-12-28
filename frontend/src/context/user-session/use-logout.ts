import { type RefObject, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { trackPurge } from "@/lib/offline/cache/purge-gate";
import { useQueryClient } from "@tanstack/react-query";
import { withBrowserSentry } from "@/lib/sentry/browser/browser-sentry";

import { usePathname, useRouter } from "@/i18n/navigation";
import { isProtectedRoute } from "@/constants/auth/protected-routes";
import { closeShownMessages } from "@/lib/push/browser-subscription";
import { stopPushHere } from "@/lib/push/stop-push-here";
import {
  finishPendingSignOut,
  signOutOrDefer,
} from "@/lib/auth/account/pending-sign-out";
import {
  ANONYMOUS_IDENTITY,
  getCacheIdentity,
  forgetTabIdentity,
  hasExternalIdentityChange,
  setCacheIdentity,
} from "@/lib/offline/cache/cache-identity";
import { purgeOfflineCache } from "@/lib/offline/cache/purge";
import { deleteQueueForIdentity } from "@/lib/offline/queue/queue-store";
import {
  getLastSession,
  getPendingSignOut,
} from "@/utils/browser/storage/auth";
import { createStorageSubscription } from "@/utils/browser/storage/storage-subscription";
import { removeFormDraftsFor } from "@/utils/browser/storage/drafts";

const otherTabs = createStorageSubscription();

export function useLogout(
  cacheIdentityRef: RefObject<string | null>,
  forgetAccount: () => void,
  identity: string,
  sessionId: string | null,
) {
  const t = useTranslations("common.offline");
  const [atBoot] = useState(getLastSession);
  const targetSession =
    sessionId ?? (atBoot?.userId === identity ? atBoot.sessionId : null);
  const queryClient = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    function reconcile() {
      const current = cacheIdentityRef.current;
      if (!current) return;
      const pending = getPendingSignOut();
      if (
        !hasExternalIdentityChange() &&
        !(
          pending?.userId === current &&
          (!sessionId || !pending.sessionId || pending.sessionId === sessionId)
        )
      )
        return;
      if (
        pending?.userId === current &&
        pending.sessionId &&
        sessionId &&
        pending.sessionId !== sessionId
      )
        return;
      void closeShownMessages().catch(() => undefined);
      cacheIdentityRef.current = null;
      forgetTabIdentity();
      forgetAccount();
      withBrowserSentry((sentry) => sentry.setUser(null));
      void purgeOfflineCache(queryClient, current);
    }
    function resume() {
      reconcile();
      if (navigator.onLine && document.visibilityState !== "hidden")
        void finishPendingSignOut();
    }
    const unsubscribe = otherTabs.subscribe(reconcile);
    window.addEventListener("online", resume);
    window.addEventListener("focus", resume);
    window.addEventListener("pageshow", reconcile);
    document.addEventListener("visibilitychange", reconcile);
    reconcile();
    return () => {
      unsubscribe();
      window.removeEventListener("online", resume);
      window.removeEventListener("focus", resume);
      window.removeEventListener("pageshow", reconcile);
      document.removeEventListener("visibilitychange", reconcile);
    };
  }, [cacheIdentityRef, forgetAccount, queryClient, sessionId]);

  return async function logout() {
    function warnLocal() {
      toast.warning(t("signOutLocal"), {
        duration: Infinity,
        closeButton: true,
      });
    }
    const leavingIdentity = identity;
    const known = getLastSession();
    if (identity === ANONYMOUS_IDENTITY || identity !== getCacheIdentity())
      return;
    if (
      known &&
      (known.userId !== identity ||
        (!sessionId && known.sessionId && known.sessionId !== targetSession))
    ) {
      cacheIdentityRef.current = null;
      forgetTabIdentity();
      forgetAccount();
      withBrowserSentry((sentry) => sentry.setUser(null));
      warnLocal();
      return;
    }
    const stoppingPush = stopPushHere(targetSession);
    const ending = signOutOrDefer({
      userId: identity,
      sessionId: targetSession,
    });
    withBrowserSentry((sentry) => sentry.setUser(null));
    forgetAccount();
    cacheIdentityRef.current = null;
    setCacheIdentity(null);
    if (!targetSession) warnLocal();
    const purge = purgeOfflineCache(queryClient, leavingIdentity);
    // A sign-out the person chose: the dialog before it already offered to send these first.
    const discard = deleteQueueForIdentity(leavingIdentity).catch(
      (error: unknown) =>
        console.error("Failed to drop the unsent list changes", error),
    );
    trackPurge(discard);
    await Promise.all([purge, discard, ending, stoppingPush]);
    if (getCacheIdentity() !== ANONYMOUS_IDENTITY) return;
    // Again after the purge, because a form unmounted by sign-out flushes its draft during it.
    removeFormDraftsFor(leavingIdentity);
    // Staying on a protected route signed out would just show a login gate.
    if (isProtectedRoute(pathname)) router.push("/");
  };
}
