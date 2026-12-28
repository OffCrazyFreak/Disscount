import { forgetWatchAliases } from "./sending/watch-aliases";
import { createStore, del, delMany, entries, get, set } from "idb-keyval";

import { getCacheIdentity } from "@/lib/offline/cache/cache-identity";
import {
  canWriteAfterPurges,
  currentPurgeGeneration,
} from "@/lib/offline/cache/purge-gate";
import {
  replaceIf,
  updateIfPresent,
} from "@/lib/offline/card-photos/idb-transactions";
import { QUEUED_WRITE_MAX_AGE_MS } from "@/lib/offline/writes/queued-write-expiry";
import type { IQueuedChange } from "@/lib/offline/queue/queued-change";

let store: ReturnType<typeof createStore> | undefined;

// Its own database, because the snapshot is rewritten whole, late, and a purge deletes it.
function queueStore() {
  store ??= createStore("pingai-list-queue", "changes");
  return store;
}

// Without IndexedDB, when the browser refuses it, or after one failed write, the queue still works while the tab lives.
interface IReceipt {
  // Older tabs delete foreign entries by id. Reserve a non-queue id so they cannot erase a receipt.
  id: "receipt";
  changeId: string;
  owner: string;
  outcome: "sent" | "refused";
  expiresAt: number;
}

type StoredRecord = IQueuedChange | IReceipt;
// Keep id and identity for older sign-out purges. Older senders ignore this status and discard only later orders.
type DiskRecord =
  | StoredRecord
  | (Omit<IQueuedChange, "status"> & {
      status: "receipt-required";
      queueStatus: IQueuedChange["status"];
    });

function encode(entry: IQueuedChange): DiskRecord {
  return {
    ...entry,
    order: "!" + entry.order,
    status: "receipt-required",
    queueStatus: entry.status,
  };
}

function decode(entry: DiskRecord): StoredRecord {
  if ("outcome" in entry || entry.status !== "receipt-required") return entry;
  const { queueStatus, ...stored } = entry;
  return { ...stored, status: queueStatus, order: stored.order.slice(1) };
}

const memoryOnly = new Map<string, StoredRecord>();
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

export function byOrder(a: IQueuedChange, b: IQueuedChange) {
  return a.order < b.order ? -1 : a.order > b.order ? 1 : 0;
}

/** Read from disk each time, so a change another tab queued is seen too. */
export async function readQueuedChanges(
  identity = getCacheIdentity(),
): Promise<IQueuedChange[]> {
  const all = await readAllRecords();
  const expired = all.filter(
    (entry) => "outcome" in entry && entry.expiresAt <= Date.now(),
  );
  if (expired.length) await removeRecords(expired);
  return all
    .filter(
      (entry): entry is IQueuedChange =>
        "change" in entry && entry.identity === identity,
    )
    .sort(byOrder);
}

/** False when a purge ran meanwhile, so a change made before sign-out never lands in the next account's queue. */
export async function writeQueuedChange(
  entry: IQueuedChange,
  generation = currentPurgeGeneration(),
): Promise<boolean> {
  if (!(await canWriteAfterPurges(generation))) return false;

  await durably(
    () => set(entry.id, encode(entry), queueStore()),
    () => void memoryOnly.set(entry.id, entry),
  );
  return true;
}

// Keep the old snapshot on a storage failure. Memory alone cannot survive the next restart.
export async function insertLegacyChange(
  entry: IQueuedChange,
  generation: number,
) {
  if (
    !(await canWriteAfterPurges(generation)) ||
    getCacheIdentity() !== entry.identity
  ) {
    throw new Error("The account changed during migration");
  }
  await replaceIf<DiskRecord>(
    entry.id,
    queueStore(),
    (stored) => stored === undefined,
    encode(entry),
  );
}

/** A change discarded while a send was running must not go out after all. */
export async function isStillQueued(id: string): Promise<boolean> {
  if (deletedIds.has(id)) return false;
  const local = memoryOnly.get(id);
  if (local) return "change" in local;
  if (!hasIndexedDb()) return false;

  try {
    const stored = await get<DiskRecord>(id, queueStore());
    const record = stored && decode(stored);
    return !!record && "change" in record && !recoveredOutcome(record);
  } catch {
    // Unreadable storage must not make the sender skip changes nobody discarded.
    return true;
  }
}

// Replace the payload atomically. A tab that missed the response can still tell how the send ended.
export async function finishQueuedChange(
  entry: IQueuedChange,
  outcome: IReceipt["outcome"],
) {
  const receipt: IReceipt = {
    id: "receipt",
    changeId: entry.id,
    owner: entry.identity,
    outcome,
    expiresAt:
      Date.now() +
      (entry.id.startsWith("legacy:") ||
      (entry.change.kind === "cardPut" && entry.change.submitId)
        ? QUEUED_WRITE_MAX_AGE_MS
        : 10 * 60 * 1000),
  };
  pendingUpdates.delete(entry.id);
  const local = memoryOnly.get(entry.id);
  if (local && "outcome" in local) return local.outcome;
  if (local && entry.change.kind === "cardPut" && entry.change.submitId) {
    // The photo can survive in its own database even when the card could not fit.
    await durably(
      () => set(entry.id, receipt, queueStore()),
      () => rememberOutcome(entry.id, receipt),
    );
  }
  const kept = local
    ? receipt
    : await durably(
        async () => {
          try {
            return await saveReceipt(receipt);
          } catch (error) {
            if (isStorageRefused(error)) throw error;
            return saveReceipt(receipt);
          }
        },
        () => {
          rememberOutcome(entry.id, receipt);
          return receipt;
        },
      );
  memoryOnly.set(entry.id, kept);
  return kept.outcome;
}

// A second storage mechanism can survive repeated IndexedDB aborts. No account or payload goes into localStorage.
function rememberOutcome(id: string, receipt?: IReceipt) {
  try {
    const key = "pingai-queue-result:" + id;
    if (receipt)
      localStorage.setItem(
        key,
        JSON.stringify([receipt.outcome, receipt.expiresAt]),
      );
    else localStorage.removeItem(key);
  } catch {
    // When both stores are unavailable only the current tab knows the outcome.
  }
}

function recoveredOutcome(
  entry: Pick<IQueuedChange, "id" | "identity">,
): IReceipt | undefined {
  try {
    const raw = localStorage.getItem("pingai-queue-result:" + entry.id);
    if (!raw) return;
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return;
    const [outcome, expiresAt] = value;
    if (
      (outcome === "sent" || outcome === "refused") &&
      typeof expiresAt === "number"
    ) {
      return {
        id: "receipt",
        changeId: entry.id,
        owner: entry.identity,
        outcome,
        expiresAt,
      };
    }
  } catch {
    return;
  }
}

async function saveReceipt(receipt: IReceipt) {
  let kept = receipt;
  await updateIfPresent<DiskRecord>(
    receipt.changeId,
    queueStore(),
    (stored) => {
      if ("outcome" in stored) {
        kept = stored;
        return stored;
      }
      return stored.identity === receipt.owner ? receipt : stored;
    },
  );
  return kept;
}

export async function readOutcome(id: string, identity: string) {
  const record =
    memoryOnly.get(id) ??
    (await durably(
      async () => {
        try {
          return await get<DiskRecord>(id, queueStore());
        } catch (error) {
          if (isStorageRefused(error)) throw error;
          return get<DiskRecord>(id, queueStore());
        }
      },
      () => undefined,
    ));
  if (!record || !("outcome" in record)) {
    if (
      getCacheIdentity() !== identity ||
      (record && record.identity !== identity)
    )
      return;
    const fallback = recoveredOutcome({ id, identity });
    return fallback && fallback.expiresAt > Date.now()
      ? fallback.outcome
      : undefined;
  }
  if (record.owner !== identity || record.expiresAt <= Date.now()) return;
  return record.outcome;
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
  if (inMemory && "change" in inMemory) memoryOnly.set(id, updater(inMemory));

  // A failed disk update keeps the new state beside the disk, or a refused change would be sent again.
  await durably(
    async () => {
      await updateIfPresent<DiskRecord>(id, queueStore(), (stored) => {
        const entry = decode(stored);
        if ("outcome" in entry) return entry;
        const earlier = pendingUpdates.get(id);
        return encode(updater(earlier ? earlier(entry) : entry));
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
      const removing = [...ids, ...retried];
      await delMany(removing, queueStore());
      for (const id of removing) rememberOutcome(id);
      for (const id of retried) deletedIds.delete(id);
    },
    () => ids.forEach((id) => deletedIds.add(id)),
  );
}

function ownerOf(record: StoredRecord) {
  return "outcome" in record ? record.owner : record.identity;
}

// A failed migration can leave the older card write visible only to the restoring tab.
function migrationKey(identity: string) {
  return "pingai-card-migration:" + identity;
}

export function migrationPending(identity: string) {
  try {
    return Number(localStorage.getItem(migrationKey(identity))) >= Date.now();
  } catch {
    return false;
  }
}

export function markMigration(identity: string, expiresAt?: number) {
  try {
    if (expiresAt !== undefined)
      localStorage.setItem(migrationKey(identity), String(expiresAt));
    else localStorage.removeItem(migrationKey(identity));
  } catch {
    // When storage is disabled the sender still checks this tab's mutation cache.
  }
}

export async function deleteQueueForIdentity(identity: string) {
  forgetWatchAliases(identity);
  markMigration(identity);
  await removeRecords(
    (await readAllRecords()).filter((record) => ownerOf(record) === identity),
  );
}

async function removeRecords(records: StoredRecord[]) {
  const ids = records.map((entry) =>
    "outcome" in entry ? entry.changeId : entry.id,
  );
  for (const id of ids) {
    memoryOnly.delete(id);
    pendingUpdates.delete(id);
  }
  await deleteFromDisk(ids);
}

async function readDisk() {
  try {
    return await entries<string, DiskRecord>(queueStore());
  } catch (error) {
    // One retry, because a read that fails once would make the queue look empty, sign-out question included.
    if (isStorageRefused(error)) throw error;
    return entries<string, DiskRecord>(queueStore());
  }
}

async function mergeMemoryRecords(byId: Map<string, StoredRecord>) {
  for (const [id, entry] of memoryOnly) {
    const stored = byId.get(id);
    // Deleting the payload alone would let an old snapshot replay it.
    if ("outcome" in entry && stored && "change" in stored) {
      await durably(
        async () => {
          byId.set(id, await saveReceipt(entry));
          rememberOutcome(id);
          if (memoryOnly.get(id) === entry) memoryOnly.delete(id);
        },
        () => undefined,
      );
      if (memoryOnly.get(id) !== entry) continue;
    }
    byId.set(id, entry);
  }
}

async function readAllRecords(): Promise<StoredRecord[]> {
  return durably(
    async () => {
      const byId = new Map(
        (await readDisk()).map(([key, value]) => [key, decode(value)] as const),
      );
      for (const id of deletedIds) byId.delete(id);
      for (const [id, update] of pendingUpdates) {
        const onDisk = byId.get(id);
        if (onDisk && "change" in onDisk) byId.set(id, update(onDisk));
      }
      for (const [id, record] of byId) {
        if (!("change" in record) || memoryOnly.has(id)) continue;
        const recovered = recoveredOutcome(record);
        if (recovered) memoryOnly.set(id, recovered);
      }
      await mergeMemoryRecords(byId);
      return [...byId.values()];
    },
    () => [...memoryOnly.values()],
  );
}

/** Another account signing in on this device drops what earlier accounts left unsent. */
export async function deleteQueueExceptFor(identity: string) {
  forgetWatchAliases(identity, true);
  const others = (await readAllRecords()).filter(
    (record) => ownerOf(record) !== identity,
  );
  if (others.length || deletedIds.size) await removeRecords(others);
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
