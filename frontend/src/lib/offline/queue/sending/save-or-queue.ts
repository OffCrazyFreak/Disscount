import { onlineManager, type QueryClient } from "@tanstack/react-query";

import { queueChange } from "@/lib/offline/queue/queue-change";
import { getQueuedChanges, queueReady } from "@/lib/offline/queue/queue-state";
import { laneOf, type SettingsChange } from "@/lib/offline/queue/queued-change";
import { isNetworkFailure } from "@/lib/offline/writes/is-network-failure";

/** Sent directly when it can be, so the form still shows what the server refuses; else queued. */
export async function saveOrQueue(
  queryClient: QueryClient,
  change: SettingsChange,
  send: () => Promise<unknown>,
): Promise<void> {
  await queueReady();
  // A direct save ahead of a waiting one would be overwritten by the older value.
  const isWaiting = getQueuedChanges().some(
    (entry) => entry.status === "pending" && entry.lane === laneOf(change),
  );

  if (onlineManager.isOnline() && !isWaiting) {
    try {
      await send();
      return;
    } catch (error) {
      if (!isNetworkFailure(error)) throw error;
    }
  }

  await queueChange(queryClient, change);
}
