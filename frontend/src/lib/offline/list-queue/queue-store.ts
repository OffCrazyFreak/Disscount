import { createStore, del, delMany, entries, set } from "idb-keyval";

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

// Without IndexedDB (blocked storage) the queue still works while the tab lives.
const memoryOnly = new Map<string, IQueuedChange>();

function hasIndexedDb() {
  return typeof indexedDB !== "undefined";
}

function byOrder(a: IQueuedChange, b: IQueuedChange) {
  return a.order < b.order ? -1 : a.order > b.order ? 1 : 0;
}

/** Read from disk each time, so a change another tab queued is seen too. */
export async function readQueuedChanges(
  identity = getCacheIdentity(),
): Promise<IQueuedChange[]> {
  const all = hasIndexedDb()
    ? (await entries<string, IQueuedChange>(queueStore())).map(
        ([, value]) => value,
      )
    : [...memoryOnly.values()];

  return all.filter((entry) => entry.identity === identity).sort(byOrder);
}

/** False when a purge ran meanwhile, so a change made before sign-out never lands in the next account's queue. */
export async function writeQueuedChange(
  entry: IQueuedChange,
  generation = currentPurgeGeneration(),
): Promise<boolean> {
  if (!(await canWriteAfterPurges(generation))) return false;

  if (hasIndexedDb()) await set(entry.id, entry, queueStore());
  else memoryOnly.set(entry.id, entry);
  return true;
}

export async function deleteQueuedChange(id: string): Promise<void> {
  if (hasIndexedDb()) await del(id, queueStore());
  else memoryOnly.delete(id);
}

/** Leaves an entry another tab already sent and deleted, instead of writing it back. */
export async function updateQueuedChange(
  id: string,
  updater: (entry: IQueuedChange) => IQueuedChange,
): Promise<void> {
  if (!hasIndexedDb()) {
    const entry = memoryOnly.get(id);
    if (entry) memoryOnly.set(id, updater(entry));
    return;
  }

  await updateIfPresent<IQueuedChange>(id, queueStore(), updater);
}

export async function deleteQueueForIdentity(identity: string) {
  const ids = (await readQueuedChanges(identity)).map((entry) => entry.id);
  if (!hasIndexedDb()) {
    for (const id of ids) memoryOnly.delete(id);
    return;
  }

  await delMany(ids, queueStore());
}

export function resetQueueStoreForTests() {
  memoryOnly.clear();
}
