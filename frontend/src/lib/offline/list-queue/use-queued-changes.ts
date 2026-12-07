"use client";

import { useSyncExternalStore } from "react";

import {
  laneOf,
  subjectOf,
  type IQueuedChange,
  type QueuedChangeStatus,
} from "@/lib/offline/list-queue/queued-change";
import {
  getQueuedChanges,
  subscribeToQueue,
} from "@/lib/offline/list-queue/queue-state";

const NONE: readonly IQueuedChange[] = [];

export function useQueuedChanges() {
  return useSyncExternalStore(subscribeToQueue, getQueuedChanges, () => NONE);
}

/** Only a refused change shows, because a waiting one is safe on the device and sends itself. */
function statusOf(changes: readonly IQueuedChange[]) {
  return changes.some((entry) => entry.status === "failed")
    ? "failed"
    : undefined;
}

/** For an item row, or a watched product with one id per watch type: only changes to those. */
export function useQueuedStatus(
  subjectIds: string | readonly string[],
): QueuedChangeStatus | undefined {
  const changes = useQueuedChanges();
  const ids = typeof subjectIds === "string" ? [subjectIds] : subjectIds;
  return statusOf(
    changes.filter((entry) => ids.includes(subjectOf(entry.change))),
  );
}

/** For a list row: the list and every item on it. */
export function useQueuedListStatus(
  listId: string,
): QueuedChangeStatus | undefined {
  const changes = useQueuedChanges();
  const lane = laneOf({ kind: "listDelete", listId });
  return statusOf(changes.filter((entry) => entry.lane === lane));
}

/** A poll is safe meanwhile, but pausing it saves requests that would only repeat what is on screen. */
export function useListHasPendingChanges(listId: string): boolean {
  const lane = laneOf({ kind: "listDelete", listId });
  return useQueuedChanges().some(
    (entry) => entry.lane === lane && entry.status === "pending",
  );
}
