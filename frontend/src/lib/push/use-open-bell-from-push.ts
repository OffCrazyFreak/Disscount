import { useEffect, useEffectEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { NOTIFICATION_QUERY_KEYS } from "@/lib/api/notifications/keys";
import { countPushEvent } from "@/lib/push/count-push-event";
import {
  isWorkerMessage,
  PUSH_OPENED_MESSAGE,
} from "@/lib/push/worker-messages";

const PARAM = "bell";

/** Takes the mark a tapped push leaves in the address, so a reload does not open the bell again. */
function takePushMark(): boolean {
  const url = new URL(window.location.href);
  if (url.searchParams.get(PARAM) !== "push") return false;

  url.searchParams.delete(PARAM);
  window.history.replaceState(window.history.state, "", url);

  return true;
}

/** For the bell itself, which mounts only once the person is known; anything earlier would ask a bell not there yet. */
export function useOpenBellFromPush(isEnabled: boolean, open: () => void) {
  const queryClient = useQueryClient();

  const handleOpened = useEffectEvent(() => {
    countPushEvent("opened");
    open();
    // The saved bell may be from before the news in the push.
    void queryClient.invalidateQueries({
      queryKey: NOTIFICATION_QUERY_KEYS.bell,
    });
  });

  useEffect(() => {
    if (!isEnabled) return;

    if (takePushMark()) handleOpened();

    function handleMessage({ data }: MessageEvent) {
      if (isWorkerMessage(data, PUSH_OPENED_MESSAGE)) handleOpened();
    }

    navigator.serviceWorker?.addEventListener("message", handleMessage);

    return () =>
      navigator.serviceWorker?.removeEventListener("message", handleMessage);
  }, [isEnabled]);
}
