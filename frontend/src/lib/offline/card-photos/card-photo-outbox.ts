import type { QueryClient } from "@tanstack/react-query";
import { createStore, del, delMany, get, keys } from "idb-keyval";
import { toast } from "sonner";

import type { CardPhotoSlot } from "@/constants/card-codes";
import { DIGITAL_CARD_QUERY_KEYS } from "@/lib/api/digital-cards/keys";
import { setCardPhotoInCache } from "@/lib/api/digital-cards/photo-cache";
import {
  deleteCardPhoto,
  uploadCardPhoto,
} from "@/lib/api/digital-cards/photo-queries";
import { getCacheIdentity } from "@/lib/offline/cache/cache-identity";
import { failureAction, httpStatus } from "@/lib/offline/writes/failure-policy";
import {
  deleteIf,
  replaceIf,
  swap,
} from "@/lib/offline/card-photos/idb-transactions";
import {
  canWriteAfterPurges,
  currentPurgeGeneration,
} from "@/lib/offline/cache/purge-gate";
import { getQueuedChanges } from "@/lib/offline/queue/queue-state";
import {
  publishRefusedPhotos,
  type IRefusedPhoto,
} from "@/lib/offline/card-photos/refused-photos-state";
import { isQueuedWriteExpired } from "@/lib/offline/writes/queued-write-expiry";
import {
  photoSlotKey,
  runExclusive,
} from "@/lib/offline/card-photos/slot-lock";

interface IBytes {
  buf: ArrayBuffer;
  type: string;
}

interface IOutboxEntry {
  identity: string;
  cardId: string;
  slot: CardPhotoSlot;
  /** Absent on entries written before removals could be queued, which are uploads. */
  op?: "put" | "delete";
  /** Changes on every enqueue, so a finished send never deletes a newer entry. */
  nonce: string;
  /** Absent on entries queued before queued writes expired, which never expire. */
  queuedAt?: number;
  /** The card save this choice was made with, so a refused replay of that save drops it too. */
  submitId?: string;
  full?: IBytes;
  thumb?: IBytes;
  /** Refused or waited too long: kept with the red chip until discarded, like a refused list change. */
  status?: "failed";
}

let store: ReturnType<typeof createStore> | undefined;

function outboxStore() {
  store ??= createStore("pingai-card-photo-outbox", "uploads");
  return store;
}

function entryKey(identity: string, cardId: string, slot: CardPhotoSlot) {
  return `${identity}:${cardId}:${slot}`;
}

async function toBytes(blob: Blob): Promise<IBytes> {
  return { buf: await blob.arrayBuffer(), type: blob.type };
}

function toBlob({ buf, type }: IBytes) {
  return new Blob([buf], { type });
}

/** What an enqueue wrote, plus the entry it replaced, so a refused save can put that one back. */
export interface IQueuedEntry {
  nonce: string;
  replaced?: IOutboxEntry;
}

async function writeEntry(
  cardId: string,
  slot: CardPhotoSlot,
  submitId: string | undefined,
  build: (base: IOutboxEntry) => Promise<IOutboxEntry>,
) {
  // Captured before any await: the entry belongs to the account that asked for it.
  const identity = getCacheIdentity();
  const generation = currentPurgeGeneration();
  const entry = await build({
    identity,
    cardId,
    slot,
    nonce: crypto.randomUUID(),
    queuedAt: Date.now(),
    submitId,
  });

  if (!(await canWriteAfterPurges(generation))) return undefined;

  const replaced = await swap<IOutboxEntry>(
    entryKey(identity, cardId, slot),
    outboxStore(),
    entry,
  );
  return { nonce: entry.nonce, replaced } satisfies IQueuedEntry;
}

/** One entry per slot, so a newer photo replaces one still waiting to be sent. */
export function enqueueCardPhoto(
  cardId: string,
  slot: CardPhotoSlot,
  full: Blob,
  thumb?: Blob,
  submitId?: string,
) {
  return writeEntry(cardId, slot, submitId, async (base) => ({
    ...base,
    op: "put",
    full: await toBytes(full),
    thumb: thumb ? await toBytes(thumb) : undefined,
  }));
}

/** Replaces a waiting upload for the slot too, since the removal is the newer intent. */
export function enqueueCardPhotoRemoval(
  cardId: string,
  slot: CardPhotoSlot,
  submitId?: string,
) {
  return writeEntry(cardId, slot, submitId, async (base) => ({
    ...base,
    op: "delete",
  }));
}

// Submits whose form is still open in this tab: their own catch hands the photos back, with what they replaced.
const liveSubmits = new Set<string>();

export function trackLiveCardSubmit(submitId: string) {
  liveSubmits.add(submitId);
  return () => liveSubmits.delete(submitId);
}

/** A refused save replayed after a reload takes its photos along, so they never land on an unchanged card. */
export async function discardPhotosOfRefusedSave(
  cardId: string,
  submitId: string | undefined,
) {
  if (!submitId || liveSubmits.has(submitId)) return;

  const prefix = `${getCacheIdentity()}:${cardId}:`;
  for (const key of await keys<string>(outboxStore())) {
    if (!String(key).startsWith(prefix)) continue;
    await deleteIf<IOutboxEntry>(
      key,
      outboxStore(),
      (entry) => entry?.submitId === submitId,
    );
  }
}

/** By nonce, so a newer choice queued for the slot meanwhile stays; the entry it replaced comes back. */
export function discardQueuedCardPhoto(
  cardId: string,
  slot: CardPhotoSlot,
  { nonce, replaced }: IQueuedEntry,
) {
  return replaceIf<IOutboxEntry>(
    entryKey(getCacheIdentity(), cardId, slot),
    outboxStore(),
    (entry) => entry?.nonce === nonce,
    replaced,
  );
}

/** True when an upload (not a removal) is waiting for the slot. */
export async function hasQueuedCardPhoto(cardId: string, slot: CardPhotoSlot) {
  const entry = await get<IOutboxEntry>(
    entryKey(getCacheIdentity(), cardId, slot),
    outboxStore(),
  );
  return entry !== undefined && entry.op !== "delete";
}

/** Uploads and removals still waiting for the signed-in account, which a sign-out would delete. */
export async function countQueuedCardPhotos() {
  if (typeof indexedDB === "undefined") return 0;

  const prefix = `${getCacheIdentity()}:`;
  // A storage that cannot be read must never block a sign-out, like the purge after it.
  const queued = await keys<string>(outboxStore()).catch(() => []);
  return queued.filter((key) => String(key).startsWith(prefix)).length;
}

export async function deleteOutboxForIdentity(identity: string) {
  const prefix = `${identity}:`;
  for (const key of lastHandled.keys()) {
    if (key.startsWith(prefix)) lastHandled.delete(key);
  }

  const stale = (await keys<string>(outboxStore())).filter((key) =>
    String(key).startsWith(prefix),
  );
  await delMany(stale, outboxStore());
  publishRefusedPhotos([]);
}

let replaying: Promise<void> | null = null;
let replayRequested = false;

/** The offline card reloads only after this, or the reload would cut a photo upload short. */
export async function whenCardPhotoReplayIdle(): Promise<void> {
  // One task later, so a replay the same online event starts has begun before this looks.
  await new Promise((resolve) => setTimeout(resolve, 0));
  await replaying;
}

async function send(entry: IOutboxEntry) {
  if (entry.op === "delete") {
    try {
      await deleteCardPhoto(entry.cardId, entry.slot);
    } catch (error) {
      // Already gone is the state the user asked for.
      if (httpStatus(error) !== 404) throw error;
    }
    return null;
  }

  return uploadCardPhoto(
    entry.cardId,
    entry.slot,
    toBlob(entry.full as IBytes),
    entry.thumb ? toBlob(entry.thumb) : undefined,
  );
}

// Only the keys the replay toasts use, so a caller can hand in a stable wrapper.
export type PhotoToastTranslator = (
  key: "offline.photoDeleteFailed" | "offline.photoSendFailed",
) => string;

/** Before its card's save lands a photo would answer 404; a refused save holds the photos picked with it. */
function waitsForCardSave(entry: IOutboxEntry) {
  return getQueuedChanges().some(
    ({ change, status }) =>
      change.kind === "cardPut" &&
      change.cardId === entry.cardId &&
      (status === "pending" || change.submitId === entry.submitId),
  );
}

async function readReplayable(key: string, identity: string) {
  const entry = await get<IOutboxEntry>(key, outboxStore());
  if (!entry || entry.identity !== identity) return undefined;
  if (entry.status === "failed") return undefined;
  // Its open form sends or discards it once the save answers; a refused save's photo must not slip out first.
  if (entry.submitId && liveSubmits.has(entry.submitId)) return undefined;

  return waitsForCardSave(entry) ? undefined : entry;
}

function announceDropped(
  entry: IOutboxEntry,
  error: unknown,
  t: PhotoToastTranslator,
) {
  if (httpStatus(error) === 404) return;

  toast.error(
    t(
      entry.op === "delete"
        ? "offline.photoDeleteFailed"
        : "offline.photoSendFailed",
    ),
  );
}

async function replayOnce(queryClient: QueryClient, t: PhotoToastTranslator) {
  const identity = getCacheIdentity();
  const prefix = `${identity}:`;
  const queuedKeys = (await keys<string>(outboxStore())).filter((key) =>
    String(key).startsWith(prefix),
  );

  for (const key of queuedKeys) {
    // The account or listing may have changed, so re-read rather than send a dequeued entry.
    if (getCacheIdentity() !== identity) return;

    const entry = await readReplayable(key, identity);
    if (!entry) continue;

    const { outcome, error } = await sendQueuedCardPhoto(
      queryClient,
      entry.cardId,
      entry.slot,
    );
    if (outcome === "kept") return;
    if (outcome === "dropped") announceDropped(entry, error, t);
  }
}

// A later caller still learns an earlier send's result; dropped when unwaited, as errors hold blobs.
const lastHandled = new Map<string, ISendResult>();
const waiting = new Map<string, number>();

export interface ISendResult {
  outcome: "sent" | "kept" | "dropped";
  /** The queued choice this send handled, which may be newer than the caller's own. */
  nonce?: string;
  error?: unknown;
}

/** Outbox first so a reload loses nothing; serialized so an older send cannot land after a newer. */
export function sendQueuedCardPhoto(
  queryClient: QueryClient,
  cardId: string,
  slot: CardPhotoSlot,
  keepOn404 = false,
): Promise<ISendResult> {
  const key = entryKey(getCacheIdentity(), cardId, slot);
  waiting.set(key, (waiting.get(key) ?? 0) + 1);

  return runExclusive(photoSlotKey(cardId, slot), async () => {
    try {
      const result = await sendEntry(queryClient, key, keepOn404);

      if (result) lastHandled.set(key, result);
      return result ?? lastHandled.get(key) ?? { outcome: "sent" as const };
    } finally {
      const left = (waiting.get(key) ?? 1) - 1;
      if (left > 0) {
        waiting.set(key, left);
      } else {
        waiting.delete(key);
        lastHandled.delete(key);
      }
    }
  });
}

async function sendEntry(
  queryClient: QueryClient,
  key: string,
  keepOn404: boolean,
): Promise<ISendResult | null> {
  const identity = getCacheIdentity();
  const entry = await get<IOutboxEntry>(key, outboxStore());
  if (!entry || entry.identity !== identity) return null;

  const { nonce, cardId, slot } = entry;
  const finished = (current: IOutboxEntry | undefined) =>
    current?.nonce === nonce;

  if (entry.op !== "delete" && !entry.full) {
    await del(key, outboxStore());
    return { outcome: "sent", nonce };
  }

  if (entry.status === "failed") return { outcome: "dropped", nonce };

  if (entry.queuedAt !== undefined && isQueuedWriteExpired(entry.queuedAt)) {
    await markRefused(key, entry);
    return { outcome: "dropped", nonce, error: new Error("Queued too long") };
  }

  try {
    const photo = await send(entry);

    // A newer choice queued during the send replays next and owns the cache.
    const current = await get<IOutboxEntry>(key, outboxStore());
    if (getCacheIdentity() === identity && finished(current)) {
      setCardPhotoInCache(queryClient, cardId, slot, photo);
    }
    await deleteIf<IOutboxEntry>(key, outboxStore(), finished);
    return { outcome: "sent", nonce };
  } catch (error) {
    return settleFailedSend(key, entry, error, keepOn404);
  }
}

async function settleFailedSend(
  key: string,
  entry: IOutboxEntry,
  error: unknown,
  keepOn404: boolean,
): Promise<ISendResult> {
  const { nonce } = entry;
  const notFound = httpStatus(error) === 404;
  if (failureAction(error) === "keep" || (keepOn404 && notFound)) {
    return { outcome: "kept", nonce, error };
  }

  // The card is gone, which is what any later change to it wanted too.
  if (notFound) {
    await deleteIf<IOutboxEntry>(
      key,
      outboxStore(),
      (current) => current?.nonce === nonce,
    );
  } else {
    await markRefused(key, entry);
  }
  return { outcome: "dropped", nonce, error };
}

// A storage error leaves the entry as it was, so the next replay tries it again.
async function markRefused(key: string, entry: IOutboxEntry) {
  await replaceIf<IOutboxEntry>(
    key,
    outboxStore(),
    (current) => current?.nonce === entry.nonce,
    { ...entry, status: "failed" },
  ).catch(() => undefined);
  await refreshRefusedPhotos().catch(() => undefined);
}

/** Reads the signed-in account's refused photos for the chip and the sheet. */
export async function refreshRefusedPhotos() {
  if (typeof indexedDB === "undefined") return;

  const identity = getCacheIdentity();
  const prefix = `${identity}:`;
  // A read that fails keeps what is shown, rather than hiding refused photos.
  const stored = await keys<string>(outboxStore()).catch(() => undefined);
  if (!stored) return;
  const own = stored.filter((key) => String(key).startsWith(prefix));
  const refused: IRefusedPhoto[] = [];
  for (const key of own) {
    const entry = await get<IOutboxEntry>(key, outboxStore()).catch(
      () => undefined,
    );
    if (entry?.status !== "failed") continue;

    const { cardId, slot, nonce, op = "put" } = entry;
    refused.push({ key: String(key), cardId, slot, nonce, op });
  }
  // Another account signed in meanwhile; its own refresh publishes its photos.
  if (getCacheIdentity() === identity) publishRefusedPhotos(refused);
}

/** By nonce, so a newer photo chosen for the slot meanwhile stays. */
export async function discardRefusedPhoto(
  queryClient: QueryClient,
  { key, nonce }: IRefusedPhoto,
) {
  await deleteIf<IOutboxEntry>(
    key,
    outboxStore(),
    (entry) => entry?.nonce === nonce,
  );
  await refreshRefusedPhotos();
  void queryClient.invalidateQueries({ queryKey: DIGITAL_CARD_QUERY_KEYS.me });
}

/** Call after paused card saves resume, or an upload for an unseen card answers 404. */
export async function replayCardPhotoOutbox(
  queryClient: QueryClient,
  t: PhotoToastTranslator,
) {
  if (typeof indexedDB === "undefined") return;

  if (replaying) {
    replayRequested = true;
    return replaying;
  }

  replaying = (async () => {
    try {
      do {
        replayRequested = false;
        await replayOnce(queryClient, t);
      } while (replayRequested);
    } finally {
      replaying = null;
    }
  })();
  return replaying;
}
