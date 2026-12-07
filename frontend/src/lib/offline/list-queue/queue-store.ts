import { createStore, del, delMany, entries, get, set } from "idb-keyval";

import { getCacheIdentity } from "@/lib/offline/cache/cache-identity";
import {
  canWriteAfterPurges,
  currentPurgeGeneration,
} from "@/lib/offline/cache/purge-gate";
import { updateIfPresent } from "@/lib/offline/card-photos/idb-transactions";
import type { IQueuedChange } from "@/lib/offline/list-queue/queued-change";

let store: ReturnType<typeof createStore> | undefined;

// Its own database, because the snapshot is rewritten whole once a second and a purge deletes it.
function queueStore() {
  store ??= createStore("pingai-list-queue", "changes");
  return store;
}

// Without IndexedDB, when the browser refuses it, or after one failed write, the queue still works while the tab lives.
const memoryOnly = new Map<string, IQueuedChange>();
let storageRefused = false;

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
  inMemory: () => T,
): Promise<T> {
  if (!hasIndexedDb()) return inMemory();

  try {
    return await run();
  } catch (error) {
    console.error("The list queue falls back to memory", error);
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

/** A change discarded from the sync sheet while a send was running must not go out after all. */
export async function isStillQueued(id: string): Promise<boolean> {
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
  await durably(
    () => del(id, queueStore()),
    () => undefined,
  );
}

/** Leaves an entry another tab already sent and deleted, instead of writing it back. */
export async function updateQueuedChange(
  id: string,
  updater: (entry: IQueuedChange) => IQueuedChange,
): Promise<void> {
  const inMemory = memoryOnly.get(id);
  if (inMemory) memoryOnly.set(id, updater(inMemory));

  await durably(
    () => updateIfPresent<IQueuedChange>(id, queueStore(), updater),
    () => undefined,
  );
}

export async function deleteQueueForIdentity(identity: string) {
  const ids = (await readQueuedChanges(identity)).map((entry) => entry.id);
  for (const id of ids) memoryOnly.delete(id);
  await durably(
    () => delMany(ids, queueStore()),
    () => undefined,
  );
}

async function readAllQueuedChanges(): Promise<IQueuedChange[]> {
  return durably(
    async () => {
      const onDisk = await entries<string, IQueuedChange>(queueStore());
      const byId = new Map(onDisk);
      for (const [id, entry] of memoryOnly) byId.set(id, entry);
      return [...byId.values()];
    },
    () => [...memoryOnly.values()],
  );
}

/** Another account signing in on this device drops what earlier accounts left unsent. */
export async function deleteQueueExceptFor(identity: string) {
  const ids = (await readAllQueuedChanges())
    .filter((entry) => entry.identity !== identity)
    .map((entry) => entry.id);
  if (ids.length === 0) return;

  for (const id of ids) memoryOnly.delete(id);
  await durably(
    () => delMany(ids, queueStore()),
    () => undefined,
  );
}

export function resetQueueStoreForTests() {
  memoryOnly.clear();
  storageRefused = false;
}
