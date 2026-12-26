"use client";

import { useSyncExternalStore } from "react";

import {
  isDelete,
  laneOf,
  subjectOf,
  type IQueuedChange,
} from "@/lib/offline/queue/queued-change";
import {
  getQueuedChanges,
  subscribeToQueue,
} from "@/lib/offline/queue/queue-state";

const NONE: readonly IQueuedChange[] = [];

export function useQueuedChanges() {
  return useSyncExternalStore(subscribeToQueue, getQueuedChanges, () => NONE);
}

/** Only a refused change shows, because a waiting one is safe on the device and sends itself. */
function isRefused(entry: IQueuedChange) {
  return entry.status === "failed";
}

/** For an item row, or a watched product with one id per watch type: only changes to those. */
export function useHasRefusedChange(
  subjectIds: string | readonly string[],
): boolean {
  const ids = typeof subjectIds === "string" ? [subjectIds] : subjectIds;
  return useQueuedChanges().some(
    (entry) => isRefused(entry) && ids.includes(subjectOf(entry.change)),
  );
}

/** A refused delete leaves the row on screen, faded, until the change is discarded. */
export function useHasRefusedDelete(
  subjectIds: string | readonly string[],
): boolean {
  const ids = typeof subjectIds === "string" ? [subjectIds] : subjectIds;
  return useQueuedChanges().some(
    (entry) =>
      isRefused(entry) &&
      isDelete(entry.change) &&
      ids.includes(subjectOf(entry.change)),
  );
}

/** For a list row: the list and every item on it. */
export function useListHasRefusedChange(listId: string): boolean {
  const lane = laneOf({ kind: "listDelete", listId });
  return useQueuedChanges().some(
    (entry) => isRefused(entry) && entry.lane === lane,
  );
}

/** A poll is safe meanwhile, but pausing it saves requests that would only repeat what is on screen. */
export function useListHasPendingChanges(listId: string): boolean {
  const lane = laneOf({ kind: "listDelete", listId });
  return useQueuedChanges().some(
    (entry) => entry.lane === lane && entry.status === "pending",
  );
}
