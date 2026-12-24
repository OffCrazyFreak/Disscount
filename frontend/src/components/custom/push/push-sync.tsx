"use client";

import { useEffect } from "react";
import { useLocale } from "next-intl";

import { useUser } from "@/context/user-context";
import { usePushQuery } from "@/lib/api/push/hooks";
import { savePushDevice } from "@/lib/api/push/queries";
import { useSession } from "@/lib/auth/client";
import {
  subscribeBrowser,
  unsubscribeBrowser,
} from "@/lib/push/browser-subscription";
import { useNotificationPermission } from "@/lib/push/use-notification-permission";

/** Runs on every start and new session; it only ever repeats a yes the account already gave. */
export default function PushSync() {
  const locale = useLocale();
  const { data: session, error: sessionError } = useSession();
  const { isAuthenticated, isInitializing, hasUnverifiedAccount } = useUser();
  const { data: push } = usePushQuery({ enabled: isAuthenticated });
  const permission = useNotificationPermission();

  const sessionId = session?.session.id;
  // A failed lookup says nothing about who is here.
  const isSignedOut =
    !sessionError &&
    !isInitializing &&
    !isAuthenticated &&
    !hasUnverifiedAccount;
  const publicKey = push?.isOn ? push.publicKey : null;
  // Off for the account, or someone else signed in here: what the browser still has belongs to nobody now.
  const isLeftover = isSignedOut || (push !== undefined && !push.isOn);

  useEffect(() => {
    if (isLeftover) void unsubscribeBrowser().catch(() => undefined);
  }, [isLeftover]);

  useEffect(() => {
    if (!sessionId || !publicKey || permission !== "granted") return;

    subscribeBrowser(publicKey)
      .then((address) => savePushDevice({ ...address, locale }))
      .catch(() => {
        // The next start tries again.
      });
  }, [sessionId, publicKey, permission, locale]);

  return null;
}
