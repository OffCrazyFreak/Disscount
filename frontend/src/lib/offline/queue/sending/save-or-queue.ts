import { onlineManager, type QueryClient } from "@tanstack/react-query";

import { getCacheIdentity } from "@/lib/offline/cache/cache-identity";
import { currentPurgeGeneration } from "@/lib/offline/cache/purge-gate";
import { withQueueLock } from "../queue-store";
import { nextOrder, queueChange } from "@/lib/offline/queue/queue-change";
import {
  getQueuedChanges,
  refreshQueuedChanges,
} from "@/lib/offline/queue/queue-state";
import type { SettingsChange } from "@/lib/offline/queue/queued-change";
import { classifyFailure } from "@/lib/offline/queue/sending/send-change";
import {
  isCurrentQueueOwner,
  isUnverifiedSession,
} from "@/lib/offline/queue/sending/unverified-session";

export class SettingsSaveCanceled extends Error {}

const latest = new Map<SettingsChange["kind"], Promise<unknown>>();

/** False when it can be sent again later; a refusal is thrown. */
async function wasStored(change: SettingsChange, send: () => Promise<unknown>) {
  try {
    await send();
    return true;
  } catch (error) {
    const { kind } = classifyFailure(change, error);
    if (kind === "sent") return true;
    if (kind === "offline" || kind === "retry") return false;
    throw error;
  }
}

async function save(
  queryClient: QueryClient,
  change: SettingsChange,
  isSameSession: () => boolean,
  send: () => Promise<unknown>,
  order: string,
  direct: boolean,
) {
  // Read from disk, so a change another tab queued counts too.
  await refreshQueuedChanges();
  if (!isSameSession()) throw new SettingsSaveCanceled();

  // A direct save ahead of a waiting one would be overwritten by the older value.
  const isWaiting = getQueuedChanges().some(
    (entry) => entry.status === "pending" && entry.change.kind === change.kind,
  );
  // Unchecked, the cookie may be another account's; the queue checks before it sends.
  const canSendNow =
    direct && onlineManager.isOnline() && !isWaiting && !isUnverifiedSession();
  if (canSendNow && (await wasStored(change, send))) return;

  // A sign-out or another account while the request hung dropped this change with the rest.
  if (!isSameSession()) throw new SettingsSaveCanceled();

  await queueChange(queryClient, change, { order });
}

/** Sent directly when it can be, so the form still shows what the server refuses; else queued. */
export function saveOrQueue(
  queryClient: QueryClient,
  change: SettingsChange,
  send: () => Promise<unknown>,
): Promise<void> {
  const identity = getCacheIdentity();
  const order = nextOrder(Date.now());
  const direct = onlineManager.isOnline() && !isUnverifiedSession();
  const generation = currentPurgeGeneration();
  const isSameSession = () =>
    isCurrentQueueOwner(identity) && currentPurgeGeneration() === generation;
  // Request the cross-tab lock immediately, before a later save in another tab can join the line.
  async function run() {
    if (!isSameSession()) throw new SettingsSaveCanceled();
    await save(queryClient, change, isSameSession, send, order, direct);
    if (!isSameSession()) throw new SettingsSaveCanceled();
  }
  if (!direct) return run();
  if (typeof navigator !== "undefined" && navigator.locks)
    return withQueueLock(identity, run);

  const next = (latest.get(change.kind) ?? Promise.resolve())
    .catch(() => undefined)
    .then(run);
  latest.set(change.kind, next);

  return next;
}
