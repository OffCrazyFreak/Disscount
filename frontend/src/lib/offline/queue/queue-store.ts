import { forgetWatchAliases } from "./sending/watch-aliases";
import { createStore, del, delMany, entries, get, set } from "idb-keyval";

import { getCacheIdentity } from "@/lib/offline/cache/cache-identity";
import {
  canWriteAfterPurges,
  currentPurgeGeneration,
} from "@/lib/offline/cache/purge-gate";
import { updateIfPresent } from "@/lib/offline/card-photos/idb-transactions";
import type { IQueuedChange } from "@/lib/offline/queue/queued-change";

let store: ReturnType<typeof createStore> | undefined;

// Its own database, because the snapshot is rewritten whole, late, and a purge deletes it.
function queueStore() {
  store ??= createStore("pingai-list-queue", "changes");
  return store;
}

// Without IndexedDB, when the browser refuses it, or after one failed write, the queue still works while the tab lives.
const memoryOnly = new Map<string, IQueuedChange>();
// Sent or discarded while the disk delete failed, so a disk copy left behind is not sent again.
const deletedIds = new Set<string>();
// Status changes the disk refused, applied to its copy on every read, so a refused change stays refused.
const pendingUpdates = new Map<
  string,
  (entry: IQueuedChange) => IQueuedChange
>();
let storageRefused = false;
let hasLoggedFallback = false;

function hasIndexedDb() {
  return typeof indexedDB !== "undefined" && !storageRefused;
}

// A full disk or an aborted transaction passes, so only these mean the browser will keep refusing.
function isStorageRefused(error: unknown) {
  return (
    error instanceof DOMException &&
    (error.name === "SecurityError" || error.name === "InvalidStateError")
  );
}

/** A browser can expose IndexedDB and still refuse it, so a refusal switches to memory; other errors, one call. */
async function durably<T>(
  run: () => Promise<T>,
  inMemory: () => T | Promise<T>,
): Promise<T> {
  if (!hasIndexedDb()) return inMemory();

  try {
    return await run();
  } catch (error) {
    // Once per tab, so a disk that keeps failing does not report on every queue call.
    if (!hasLoggedFallback)
      console.error("The list queue falls back to memory", error);
    hasLoggedFallback = true;
    if (isStorageRefused(error)) storageRefused = true;
    return inMemory();
  }
}

function byOrder(a: IQueuedChange, b: IQueuedChange) {
  return a.order < b.order ? -1 : a.order > b.order ? 1 : 0;
}

/** Read from disk each time, so a change another tab queued is seen too. */
export async function readQueuedChanges(
  identity = getCacheIdentity(),
): Promise<IQueuedChange[]> {
  const all = await readAllQueuedChanges();

  return all.filter((entry) => entry.identity === identity).sort(byOrder);
}

/** False when a purge ran meanwhile, so a change made before sign-out never lands in the next account's queue. */
export async function writeQueuedChange(
  entry: IQueuedChange,
  generation = currentPurgeGeneration(),
): Promise<boolean> {
  if (!(await canWriteAfterPurges(generation))) return false;

  await durably(
    () => set(entry.id, entry, queueStore()),
    () => void memoryOnly.set(entry.id, entry),
  );
  return true;
}

/** A change discarded while a send was running must not go out after all. */
export async function isStillQueued(id: string): Promise<boolean> {
  if (deletedIds.has(id)) return false;
  if (memoryOnly.has(id) || !hasIndexedDb()) return memoryOnly.has(id);

  try {
    return (await get(id, queueStore())) !== undefined;
  } catch {
    // Unreadable storage must not make the sender skip changes nobody discarded.
    return true;
  }
}

export async function deleteQueuedChange(id: string): Promise<void> {
  memoryOnly.delete(id);
  pendingUpdates.delete(id);
  await durably(
    () => del(id, queueStore()),
    () => void deletedIds.add(id),
  );
}

/** Leaves an entry another tab already sent and deleted, instead of writing it back. */
export async function updateQueuedChange(
  id: string,
  updater: (entry: IQueuedChange) => IQueuedChange,
): Promise<void> {
  const inMemory = memoryOnly.get(id);
  if (inMemory) memoryOnly.set(id, updater(inMemory));

  // A failed disk update keeps the new state beside the disk, or a refused change would be sent again.
  await durably(
    async () => {
      await updateIfPresent<IQueuedChange>(id, queueStore(), (entry) => {
        const earlier = pendingUpdates.get(id);
        return updater(earlier ? earlier(entry) : entry);
      });
      pendingUpdates.delete(id);
    },
    () => {
      if (inMemory || !hasIndexedDb()) return;
      const earlier = pendingUpdates.get(id);
      pendingUpdates.set(id, (entry) =>
        updater(earlier ? earlier(entry) : entry),
      );
    },
  );
}

// A delete that failed earlier is tried again with these, or its disk copy would outlive the sign-out.
async function deleteFromDisk(ids: string[]) {
  const retried = [...deletedIds];
  await durably(
    async () => {
      await delMany([...ids, ...retried], queueStore());
      for (const id of retried) deletedIds.delete(id);
    },
    () => ids.forEach((id) => deletedIds.add(id)),
  );
}

export async function deleteQueueForIdentity(identity: string) {
  forgetWatchAliases(identity);
  const ids = (await readQueuedChanges(identity)).map((entry) => entry.id);
  for (const id of ids) {
    memoryOnly.delete(id);
    pendingUpdates.delete(id);
  }
  await deleteFromDisk(ids);
}

async function readDisk() {
  try {
    return await entries<string, IQueuedChange>(queueStore());
  } catch (error) {
    // One retry, because a read that fails once would make the queue look empty, sign-out question included.
    if (isStorageRefused(error)) throw error;
    return entries<string, IQueuedChange>(queueStore());
  }
}

async function readAllQueuedChanges(): Promise<IQueuedChange[]> {
  return durably(
    async () => {
      const byId = new Map(await readDisk());
      for (const id of deletedIds) byId.delete(id);
      for (const [id, update] of pendingUpdates) {
        const onDisk = byId.get(id);
        if (onDisk) byId.set(id, update(onDisk));
      }
      for (const [id, entry] of memoryOnly) byId.set(id, entry);
      return [...byId.values()];
    },
    () => [...memoryOnly.values()],
  );
}

/** Another account signing in on this device drops what earlier accounts left unsent. */
export async function deleteQueueExceptFor(identity: string) {
  forgetWatchAliases(identity, true);
  const ids = (await readAllQueuedChanges())
    .filter((entry) => entry.identity !== identity)
    .map((entry) => entry.id);
  if (ids.length === 0 && deletedIds.size === 0) return;

  for (const id of ids) {
    memoryOnly.delete(id);
    pendingUpdates.delete(id);
  }
  await deleteFromDisk(ids);
}

export function resetQueueStoreForTests() {
  memoryOnly.clear();
  deletedIds.clear();
  pendingUpdates.clear();
  hasLoggedFallback = false;
  storageRefused = false;
}

/** One tab sends at a time: two tabs replaying the same queue could land an older amount after a newer one. */
export function withQueueLock(
  identity: string,
  run: (identity: string) => Promise<void>,
) {
  const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
  return locks
    ? locks.request(`pingai-list-queue:${identity}`, () => run(identity))
    : run(identity);
}
