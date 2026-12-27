import type { QueryClient } from "@tanstack/react-query";

import { discardQueuedChange } from "@/lib/offline/queue/discard-change";
import type { IQueuedChange } from "@/lib/offline/queue/queued-change";
import { getQueuedChanges } from "@/lib/offline/queue/queue-state";

export interface IRefusedChange {
  entry: IQueuedChange;
  /** Missing after a reload, or when another tab got the refusal. */
  error: unknown;
}

type OnRefused = (refused: IRefusedChange[]) => void;

let onRefused: OnRefused | undefined;

let told = 0;

/** Grows with every refusal told, so a flow can see whether one happened while it sent. */
export function countRefusalsTold() {
  return told;
}

export function setOnRefused(handler: OnRefused | undefined) {
  onRefused = handler;
}

/** A refused change is told once and dropped, except one a form is waiting on, which the form handles. */
export async function dropRefused(
  queryClient: QueryClient,
  errors: ReadonlyMap<string, unknown>,
  awaited: ReadonlySet<string>,
) {
  // Before the handler is bound nothing could be said, so the change waits for the next send.
  if (!onRefused) return;

  const refused = getQueuedChanges()
    .filter((entry) => entry.status === "failed" && !awaited.has(entry.id))
    .map((entry) => ({ entry, error: errors.get(entry.id) }));
  if (refused.length === 0) return;

  // Told before discarding, while the cache still knows what the change was about.
  told += refused.length;
  onRefused(refused);
  for (const { entry } of refused) {
    await discardQueuedChange(queryClient, entry);
  }
}
