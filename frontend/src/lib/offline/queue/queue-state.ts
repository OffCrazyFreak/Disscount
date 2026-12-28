import {
  getCacheIdentity,
  subscribeToCacheIdentity,
} from "@/lib/offline/cache/cache-identity";
import type { IQueuedChange } from "@/lib/offline/queue/queued-change";
import { byOrder, readQueuedChanges } from "@/lib/offline/queue/queue-store";

/** The current account's queue in memory, so screens and query functions read it without awaiting disk. */
let snapshot: readonly IQueuedChange[] = [];
let snapshotIdentity: string | null = null;
let loading: { identity: string; done: Promise<void> } | null = null;
const listeners = new Set<() => void>();
const lastSentAt = new Map<string, number>();
// A discard can land between a change showing and its disk write, which would otherwise bring it back.
const discarded = new Set<string>();

function publish(next: readonly IQueuedChange[]) {
  snapshot = next;
  for (const listener of listeners) listener();
}

const NONE: readonly IQueuedChange[] = [];

/** The same array until the queue changes, as useSyncExternalStore requires. */
export function getQueuedChanges(): readonly IQueuedChange[] {
  return snapshotIdentity === getCacheIdentity() ? snapshot : NONE;
}

/** For useSyncExternalStore; the identity listener also refreshes, so a sign-in shows its own queue. */
export function subscribeToQueue(listener: () => void) {
  listeners.add(listener);
  const stopIdentity = subscribeToCacheIdentity(() => {
    void refreshQueuedChanges();
    listener();
  });

  return () => {
    listeners.delete(listener);
    stopIdentity();
  };
}

export async function refreshQueuedChanges(): Promise<void> {
  const identity = getCacheIdentity();
  const changes = await readQueuedChanges(identity).catch(() => undefined);
  if (!changes || getCacheIdentity() !== identity) return;

  snapshotIdentity = identity;
  publish(changes);
}

/** Query functions await this, so the first fetch after a start already layers the queue on top. */
export function queueReady(): Promise<void> {
  const identity = getCacheIdentity();
  if (snapshotIdentity === identity) return Promise.resolve();

  // Per account, so a sign-in during the previous account's load still waits for its own queue.
  if (loading?.identity !== identity) {
    const done = refreshQueuedChanges().finally(() => {
      if (loading?.done === done) loading = null;
    });
    loading = { identity, done };
  }
  return loading.done;
}

/** Call after the entry is on disk: before the first load it reads the whole queue instead. */
export function addToQueueState(entry: IQueuedChange) {
  if (entry.identity !== getCacheIdentity()) return;
  if (snapshotIdentity !== entry.identity) {
    void refreshQueuedChanges();
    return;
  }

  const next = [...snapshot.filter((e) => e.id !== entry.id), entry];
  if (snapshot.length && snapshot[snapshot.length - 1].order > entry.order)
    next.sort(byOrder);
  publish(next);
}

export function removeFromQueueState(id: string, lane?: string) {
  if (lane) lastSentAt.set(lane, Date.now());
  publish(snapshot.filter((entry) => entry.id !== id));
}

export function markDiscarded(id: string) {
  discarded.add(id);
}

export function wasDiscarded(id: string): boolean {
  return discarded.has(id);
}

/** When this device last landed a change in the lane, so its own echo is not announced as someone else's. */
export function lastSentToLane(lane: string): number | undefined {
  return lastSentAt.get(lane);
}

export function resetQueueStateForTests() {
  snapshot = [];
  snapshotIdentity = null;
  loading = null;
  lastSentAt.clear();
  discarded.clear();
}
