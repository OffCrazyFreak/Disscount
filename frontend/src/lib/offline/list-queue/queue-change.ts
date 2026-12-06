import type { QueryClient } from "@tanstack/react-query";

import { getCacheIdentity } from "@/lib/offline/cache/cache-identity";
import { currentPurgeGeneration } from "@/lib/offline/cache/purge-gate";
import { applyChangeToCache } from "@/lib/offline/list-queue/queue-cache";
import {
  laneOf,
  type IQueuedChange,
  type ListChange,
} from "@/lib/offline/list-queue/queued-change";
import { sendQueuedChanges } from "@/lib/offline/list-queue/queue-sender";
import {
  addToQueueState,
  queueReady,
  removeFromQueueState,
} from "@/lib/offline/list-queue/queue-state";
import { writeQueuedChange } from "@/lib/offline/list-queue/queue-store";

let lastMillis = 0;
let sameMillis = 0;

// Never earlier than the last change, so a clock set back cannot send a newer change first.
function nextOrder(clock: number) {
  const now = Math.max(clock, lastMillis);
  sameMillis = now === lastMillis ? sameMillis + 1 : 0;
  lastMillis = now;
  return `${String(now).padStart(15, "0")}:${String(sameMillis).padStart(6, "0")}`;
}

/** Shown at once and on disk before this resolves, so a reload or a closed app keeps it. */
export async function queueChange(
  queryClient: QueryClient,
  change: ListChange,
): Promise<IQueuedChange> {
  await queueReady();

  // Captured before any await: the change belongs to the account that made it.
  const identity = getCacheIdentity();
  const generation = currentPurgeGeneration();
  const now = Date.now();
  const entry: IQueuedChange = {
    id: crypto.randomUUID(),
    identity,
    lane: laneOf(change),
    order: nextOrder(now),
    queuedAt: now,
    status: "pending",
    change,
  };

  addToQueueState(entry);
  await applyChangeToCache(queryClient, entry);

  if (!(await writeQueuedChange(entry, generation))) {
    removeFromQueueState(entry.id);
    return entry;
  }

  // Again, because a send that finished meanwhile republished the queue from disk without it.
  addToQueueState(entry);

  void sendQueuedChanges();
  return entry;
}
