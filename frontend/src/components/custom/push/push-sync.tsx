"use client";

import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useLocale } from "next-intl";

import { useUser } from "@/context/user-context";
import { usePushQuery } from "@/lib/api/push/hooks";
import { PUSH_QUERY_KEYS } from "@/lib/api/push/keys";
import { savePushDevice } from "@/lib/api/push/queries";
import type { PushDto } from "@/lib/api/schemas/push/push";
import { useSession } from "@/lib/auth/client";
import {
  markBrowserSaved,
  subscribeBrowser,
  unsubscribeBrowser,
} from "@/lib/push/browser-subscription";
import { watchPushTaps } from "@/lib/push/opening/push-taps";
import { useNotificationPermission } from "@/lib/push/use-notification-permission";

/** Runs on every start and new session; it only ever repeats a yes the account already gave. */
export default function PushSync() {
  const locale = useLocale();
  const queryClient = useQueryClient();
  const { data: session, isPending, error: sessionError } = useSession();
  const { isAuthenticated } = useUser();
  const { data: push } = usePushQuery({ enabled: isAuthenticated });
  const permission = useNotificationPermission();

  const sessionId = session?.session.id;
  // From the session alone: a profile that fails to load, or a failed lookup, says nothing about who is here.
  const isSignedOut = !isPending && !sessionError && !session;
  const publicKey = push?.isOn ? push.publicKey : null;
  const isSaved = push?.isDeviceSaved;
  // Off for the account, or someone else signed in here: what the browser still has belongs to nobody now.
  const isLeftover = isSignedOut || (push !== undefined && !push.isOn);

  useEffect(() => watchPushTaps(), []);

  useEffect(() => {
    if (isLeftover) void unsubscribeBrowser().catch(() => undefined);
  }, [isLeftover]);

  useEffect(() => {
    if (!sessionId || !publicKey || permission !== "granted") return;

    subscribeBrowser(publicKey, { isKnown: isSaved === true })
      .then((address) => savePushDevice({ ...address, locale }))
      .then(() => {
        markBrowserSaved();

        if (!isSaved) {
          return queryClient.invalidateQueries({
            queryKey: PUSH_QUERY_KEYS.me,
          });
        }
      })
      .catch(() =>
        // Nothing arrives here now, so settings offer to allow this device again.
        queryClient.setQueryData<PushDto>(
          PUSH_QUERY_KEYS.me,
          (saved) => saved && { ...saved, isDeviceSaved: false },
        ),
      );
  }, [sessionId, publicKey, permission, locale, isSaved, queryClient]);

  return null;
}
