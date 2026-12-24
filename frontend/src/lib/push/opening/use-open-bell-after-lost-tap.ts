import { useEffect, useEffectEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { NOTIFICATION_QUERY_KEYS } from "@/lib/api/notifications/keys";
import { PUSH_QUERY_KEYS } from "@/lib/api/push/keys";
import { getPush } from "@/lib/api/push/queries";
import type { PushDto } from "@/lib/api/schemas/push/push";
import type { BellDto } from "@/lib/api/types";
import {
  detectIOSInstallCapable,
  detectStandalone,
} from "@/lib/pwa/install-platform";
import { shownMessageTags } from "@/lib/push/browser-subscription";
import { useShowBell } from "@/lib/push/opening/use-show-bell";
import {
  getLastPushOpenedOn,
  setLastPushOpenedOn,
} from "@/utils/browser/local-storage";

interface ILostTapOptions {
  isEnabled: boolean;
  isOpen: boolean;
  open: () => void;
}

// The phone may still be tidying its list when the app comes forward.
const LIST_SETTLES_MS = 1_000;

function hasNews(bell: BellDto | undefined): boolean {
  return [...(bell?.priceDrops ?? []), ...(bell?.expiringCards ?? [])].some(
    ({ isNew }) => isNew,
  );
}

/** An iPhone can bring the app forward after a tap and tell it nothing (WebKit bug 268797, docs/PUSH.md). */
export function useOpenBellAfterLostTap({
  isEnabled,
  isOpen,
  open,
}: ILostTapOptions) {
  const queryClient = useQueryClient();

  const showBell = useShowBell(open);

  // From the cache, which knows the message whose news the bell shows now.
  const noteOpened = useEffectEvent(() => {
    const push = queryClient.getQueryData<PushDto>(PUSH_QUERY_KEYS.me);
    if (push?.lastSentOn) setLastPushOpenedOn(push.lastSentOn);
  });

  const openIfTapped = useEffectEvent(async () => {
    const { lastSentOn: day } = await queryClient.fetchQuery({
      queryKey: PUSH_QUERY_KEYS.me,
      queryFn: getPush,
      staleTime: 0,
    });
    if (!day || day === getLastPushOpenedOn()) return;

    await new Promise((resolve) => setTimeout(resolve, LIST_SETTLES_MS));
    if ((await shownMessageTags()).includes(day)) return;

    await queryClient.refetchQueries(
      { queryKey: NOTIFICATION_QUERY_KEYS.bell },
      { throwOnError: true },
    );
    const wasOpenedMeanwhile = day === getLastPushOpenedOn();
    if (wasOpenedMeanwhile || document.visibilityState !== "visible") return;

    // Also with nothing new, or a later drop that was never pushed would open the bell in this message's name.
    setLastPushOpenedOn(day);
    if (hasNews(queryClient.getQueryData(NOTIFICATION_QUERY_KEYS.bell))) {
      showBell();
    }
  });

  // Only where a tap can get lost; everywhere else it opens the bell by itself.
  const isOnIPhoneHomeScreen =
    isEnabled && detectIOSInstallCapable() && detectStandalone();

  useEffect(() => {
    if (isOnIPhoneHomeScreen && isOpen) noteOpened();
  }, [isOnIPhoneHomeScreen, isOpen]);

  useEffect(() => {
    if (!isOnIPhoneHomeScreen) return;

    function handleVisibility() {
      if (document.visibilityState !== "visible") return;

      // Without a connection there is no newer news to show either.
      openIfTapped().catch(() => undefined);
    }

    document.addEventListener("visibilitychange", handleVisibility);

    return () =>
      document.removeEventListener("visibilitychange", handleVisibility);
  }, [isOnIPhoneHomeScreen]);
}
