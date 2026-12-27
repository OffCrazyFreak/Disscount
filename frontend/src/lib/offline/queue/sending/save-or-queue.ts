import { onlineManager, type QueryClient } from "@tanstack/react-query";

import { getCacheIdentity } from "@/lib/offline/cache/cache-identity";
import { queueChange } from "@/lib/offline/queue/queue-change";
import { getQueuedChanges, queueReady } from "@/lib/offline/queue/queue-state";
import type { SettingsChange } from "@/lib/offline/queue/queued-change";
import { SEND_TIMEOUT_MS } from "@/lib/offline/queue/sending/send-change";
import { isNetworkFailure } from "@/lib/offline/writes/is-network-failure";

const latest = new Map<SettingsChange["kind"], Promise<unknown>>();

/** False when no answer came in time or at all; a refusal is thrown. */
async function wasAnswered(send: () => Promise<unknown>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const noAnswer = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), SEND_TIMEOUT_MS);
  });

  try {
    return await Promise.race([send().then(() => true), noAnswer]);
  } catch (error) {
    if (!isNetworkFailure(error)) throw error;
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function save(
  queryClient: QueryClient,
  change: SettingsChange,
  identity: string,
  send: () => Promise<unknown>,
) {
  await queueReady();
  if (getCacheIdentity() !== identity) return;

  // A direct save ahead of a waiting one would be overwritten by the older value.
  const isWaiting = getQueuedChanges().some(
    (entry) => entry.status === "pending" && entry.change.kind === change.kind,
  );
  if (onlineManager.isOnline() && !isWaiting && (await wasAnswered(send)))
    return;

  // Another account may have signed in while the request hung, and the change is not theirs.
  if (getCacheIdentity() !== identity) return;

  await queueChange(queryClient, change);
}

/** Sent directly when it can be, so the form still shows what the server refuses; else queued. */
export function saveOrQueue(
  queryClient: QueryClient,
  change: SettingsChange,
  send: () => Promise<unknown>,
): Promise<void> {
  const identity = getCacheIdentity();
  // One at a time per setting, so an earlier save that fails late cannot land after a newer one.
  const next = (latest.get(change.kind) ?? Promise.resolve())
    .catch(() => undefined)
    .then(() => save(queryClient, change, identity, send));
  latest.set(change.kind, next);

  return next;
}
