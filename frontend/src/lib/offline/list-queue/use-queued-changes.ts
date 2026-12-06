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

/** A refused change outranks one still waiting, so the red chip is never hidden behind the grey one. */
function statusOf(changes: readonly IQueuedChange[]) {
  if (changes.some((entry) => entry.status === "failed")) return "failed";
  return changes.length > 0 ? "pending" : undefined;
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

/** The amber bar's count: changes still to send, not the refused ones. */
export function usePendingChangeCount(): number {
  return useQueuedChanges().filter((entry) => entry.status === "pending")
    .length;
}

/** A poll is safe meanwhile, but pausing it saves requests that would only repeat what is on screen. */
export function useListHasPendingChanges(listId: string): boolean {
  const lane = laneOf({ kind: "listDelete", listId });
  return useQueuedChanges().some(
    (entry) => entry.lane === lane && entry.status === "pending",
  );
}
