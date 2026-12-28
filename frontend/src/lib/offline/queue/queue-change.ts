import type { QueryClient } from "@tanstack/react-query";

import { getCacheIdentity } from "@/lib/offline/cache/cache-identity";
import { currentPurgeGeneration } from "@/lib/offline/cache/purge-gate";
import { applyChangeToCache } from "@/lib/offline/queue/cache/queue-cache";
import {
  laneOf,
  type IQueuedChange,
  type OfflineChange,
} from "@/lib/offline/queue/queued-change";
import { withKeptWatchId } from "./watch-id-takeover";
import { sendQueuedChanges } from "@/lib/offline/queue/sending/queue-sender";
import {
  addToQueueState,
  getQueuedChanges,
  queueReady,
  removeFromQueueState,
  wasDiscarded,
} from "@/lib/offline/queue/queue-state";
import {
  deleteQueuedChange,
  writeQueuedChange,
} from "@/lib/offline/queue/queue-store";

let lastMillis = 0;
let sameMillis = 0;

function millisOf(order: string) {
  return Number(order.split(":")[0]);
}

// Never earlier than the last change, restored ones included, so a clock set back cannot send a newer change first.
function nextOrder(clock: number) {
  const restored = getQueuedChanges().at(-1);
  if (restored && restored.order > orderAt(lastMillis, sameMillis)) {
    lastMillis = millisOf(restored.order);
    sameMillis = Number(restored.order.split(":")[1]);
  }

  const now = Math.max(clock, lastMillis);
  sameMillis = now === lastMillis ? sameMillis + 1 : 0;
  lastMillis = now;
  return orderAt(now, sameMillis);
}

/** Sorts as made: zero-padded time, then a counter for changes made in the same millisecond. */
export function orderAt(millis: number, counter: number) {
  return `${String(millis).padStart(15, "0")}:${String(counter).padStart(6, "0")}`;
}

/** Shown at once and on disk before this resolves, so a reload or a closed app keeps it. */
export async function queueChange(
  queryClient: QueryClient,
  change: OfflineChange,
  { queuedAt = Date.now(), order }: { queuedAt?: number; order?: string } = {},
): Promise<IQueuedChange> {
  // Captured before any await: the change belongs to the account that made it.
  const identity = getCacheIdentity();
  const generation = currentPurgeGeneration();
  await queueReady();
  if (getCacheIdentity() !== identity) {
    throw new Error("The account changed before the change was stored");
  }

  const entry: IQueuedChange = {
    id: crypto.randomUUID(),
    identity,
    lane: laneOf(change),
    order: order ?? nextOrder(Date.now()),
    queuedAt,
    status: "pending",
    change,
  };

  addToQueueState(entry);
  await applyChangeToCache(queryClient, entry, identity);

  // The alias can expire before this newly queued removal is sent.
  entry.change = withKeptWatchId(change, identity);
  const stored = await writeQueuedChange(entry, generation).catch(
    (error: unknown) => {
      removeFromQueueState(entry.id);
      void queryClient.invalidateQueries();
      throw error;
    },
  );
  if (!stored) {
    removeFromQueueState(entry.id);
    return entry;
  }

  if (wasDiscarded(entry.id)) {
    await deleteQueuedChange(entry.id);
    return entry;
  }

  // Again, because a send that finished meanwhile republished the queue from disk without it.
  addToQueueState(entry);

  void sendQueuedChanges();
  return entry;
}
