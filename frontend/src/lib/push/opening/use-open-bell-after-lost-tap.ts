import { useEffect, useEffectEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { NOTIFICATION_QUERY_KEYS } from "@/lib/api/notifications/keys";
import { PUSH_QUERY_KEYS } from "@/lib/api/push/keys";
import { getPush } from "@/lib/api/push/queries";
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
export function useOpenBellAfterLostTap({ isEnabled, open }: ILostTapOptions) {
  const queryClient = useQueryClient();
  const showBell = useShowBell(open);
  // Asked for at the end, because the person may have moved to another page meanwhile.
  const showBellNow = useEffectEvent(() => showBell());

  const openIfTapped = useEffectEvent(async (left: AbortSignal) => {
    await new Promise((resolve) => setTimeout(resolve, LIST_SETTLES_MS));
    const { isOn, lastSentOn: day } = await queryClient.fetchQuery({
      queryKey: PUSH_QUERY_KEYS.me,
      queryFn: getPush,
      staleTime: 0,
    });
    if (!isOn || !day || day === getLastPushOpenedOn()) return;
    if ((await shownMessageTags()).includes(day)) return;

    await queryClient.refetchQueries(
      { queryKey: NOTIFICATION_QUERY_KEYS.bell },
      { throwOnError: true },
    );
    const bell = queryClient.getQueryState<BellDto>(
      NOTIFICATION_QUERY_KEYS.bell,
    );
    // Still asking means the connection went, and the old answer says nothing about this message.
    if (left.aborted || bell?.fetchStatus !== "idle") return;
    if (document.visibilityState !== "visible") return;

    // Also with nothing new, or a later drop that was never pushed would open the bell in this message's name.
    setLastPushOpenedOn(day);
    if (hasNews(bell.data)) showBellNow();
  });

  // Only where a tap can get lost; everywhere else it opens the bell by itself.
  const isOnHomeScreen =
    isEnabled && detectIOSInstallCapable() && detectStandalone();

  useEffect(() => {
    if (!isOnHomeScreen) return;

    const leaving = new AbortController();

    function handleVisibility() {
      if (document.visibilityState !== "visible") return;

      // Without a connection there is no newer news to show either.
      openIfTapped(leaving.signal).catch(() => undefined);
    }

    document.addEventListener("visibilitychange", handleVisibility, {
      signal: leaving.signal,
    });

    return () => leaving.abort();
  }, [isOnHomeScreen]);
}
