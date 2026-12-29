"use client";

import { useSyncExternalStore } from "react";

import { laneOf, type IQueuedChange } from "@/lib/offline/queue/queued-change";
import {
  getQueuedChanges,
  subscribeToQueue,
} from "@/lib/offline/queue/queue-state";

const NONE: readonly IQueuedChange[] = [];

export function useQueuedChanges() {
  return useSyncExternalStore(subscribeToQueue, getQueuedChanges, () => NONE);
}

/** A poll is safe meanwhile, but pausing it saves requests that would only repeat what is on screen. */
export function useListHasPendingChanges(listId: string): boolean {
  const lane = laneOf({ kind: "listDelete", listId });
  return useQueuedChanges().some(
    (entry) => entry.lane === lane && entry.status === "pending",
  );
}
