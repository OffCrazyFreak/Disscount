import { onlineManager, type QueryClient } from "@tanstack/react-query";

import {
  canWriteAfterPurges,
  currentPurgeGeneration,
} from "@/lib/offline/cache/purge-gate";
import { getPendingSignOut } from "@/utils/browser/storage/auth";
import { hasOldCardWrites } from "../migrate-card-mutations";
import { limitReachedOf } from "@/lib/limits/limit-reached";
import { showLimitReached } from "@/lib/limits/limit-reached-store";
import { getCacheIdentity } from "@/lib/offline/cache/cache-identity";
import { FAVORITE_STORE_QUERY_KEYS } from "@/lib/api/favorite-stores/keys";
import { requestPersistentStorage } from "@/lib/offline/cache/request-persistent-storage";
import { deleteForCard } from "@/lib/offline/card-photos/card-photo-store";
import {
  dropRefused,
  reportSkippedFields,
} from "@/lib/offline/queue/sending/drop-refused";
import { queryRootsOf } from "@/lib/offline/queue/cache/area-query-keys";
import {
  areaOf,
  type ChangeArea,
  type IQueuedChange,
} from "@/lib/offline/queue/queued-change";
import {
  finishQueuedChange,
  withQueueLock,
  migrationPending,
  readOutcome,
  isStillQueued,
  readQueuedChanges,
  updateQueuedChange,
} from "@/lib/offline/queue/queue-store";
import {
  getQueuedChanges,
  refreshQueuedChanges,
  removeFromQueueState,
} from "@/lib/offline/queue/queue-state";
import { sendChange } from "@/lib/offline/queue/sending/send-change";
import {
  checkSessionFor,
  type CheckSession,
} from "@/lib/offline/queue/sending/session-check";
import {
  renameWatch,
  takeOverWatchId,
  withKeptWatchId,
} from "@/lib/offline/queue/watch-id-takeover";
import { isQueuedWriteExpired } from "@/lib/offline/writes/queued-write-expiry";

// Five tries in about 15 seconds, like card writes; the change then waits for the next start, reconnect or return.
const MAX_ATTEMPTS = 5;
const MAX_DELAY_MS = 30_000;

export function retryDelay(failures: number) {
  return Math.min(1000 * 2 ** (failures - 1), MAX_DELAY_MS);
}

interface IRun {
  queryClient: QueryClient;
  identity: string;
  /** Set when there is no network or no session, which stops every lane. */
  halted: boolean;
  lostNetwork: boolean;
  settledAreas: Set<ChangeArea>;
  limit?: ReturnType<typeof limitReachedOf>;
  savedCard: boolean;
}

let bound: {
  queryClient: QueryClient;
  checkSession: CheckSession;
} | null = null;
let drain: Promise<void> | null = null;
let drainRequested = false;

let afterCardSaved: (() => void) | undefined;

/** Card photos wait in their own outbox for their card's save, so the provider sends them after one lands. */
export function setAfterCardSaved(listener: (() => void) | undefined) {
  afterCardSaved = listener;
}

/** The provider binds its client once; a test binds its own, with a stand-in for the session check. */
export function bindListQueue(
  queryClient: QueryClient,
  checkSession: CheckSession = checkSessionFor,
) {
  bound = { queryClient, checkSession };
}

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Changes a form waits for; the reopened form shows the refusal, so nothing else does.
const confirming = new Set<string>();

// This tab's refusals by change, so the form that made a change can show why the server refused it.
const refusalErrors = new Map<string, unknown>();

async function markRefused(entry: IQueuedChange, run: IRun, error: unknown) {
  refusalErrors.set(entry.id, error);
  await updateQueuedChange(entry.id, (stored) => ({
    ...stored,
    status: "failed",
  }));
  // Also for a form's change, which then keeps its draft instead of reopening.
  const limit = limitReachedOf(error);
  if (limit) run.limit ??= limit;
  // Refetched like a sent lane, since the refused edit was on screen and the server never took it.
  run.settledAreas.add(areaOf(entry.change));
}

async function markSent(entry: IQueuedChange, run: IRun) {
  await finishQueuedChange(entry, "sent");
  removeFromQueueState(entry.id, entry.lane);
  run.settledAreas.add(areaOf(entry.change));
  // The next star tap sends the whole list, so an older read must not land while other lanes still run.
  if (entry.change.kind === "favoritesPut")
    void run.queryClient.invalidateQueries({
      queryKey: FAVORITE_STORE_QUERY_KEYS.all,
    });
  afterSent(entry, run.identity);
  if (entry.change.kind === "cardPut") run.savedCard = true;
}

function afterSent({ change }: IQueuedChange, identity: string) {
  // Worth keeping, so ask the browser not to evict the app's storage.
  if (change.kind === "cardPut" || change.kind === "listPut") {
    requestPersistentStorage();
  }

  if (change.kind === "cardDelete") {
    void deleteForCard(identity, change.cardId).catch(() => undefined);
  }
}

interface ISendResult {
  /** False stops the lane, so later changes wait behind this one. */
  done: boolean;
  /** The watch id the server kept instead of the one this device made. */
  keptWatchId?: string;
}

/** A halted run or another account holds the lane; a change discarded meanwhile is simply skipped. */
async function stopBeforeSend(
  entry: IQueuedChange,
  run: IRun,
): Promise<ISendResult | undefined> {
  // Looked up first, so an account switch during the lookup is still caught below.
  const isDiscarded = !(await isStillQueued(entry.id));
  if (
    run.halted ||
    getCacheIdentity() !== run.identity ||
    getPendingSignOut()?.userId === run.identity
  )
    return { done: false };
  if (areaOf(entry.change) === "cards" && migrationPending(run.identity))
    return { done: false };
  return isDiscarded ? { done: true } : undefined;
}

async function completeSend(
  entry: IQueuedChange,
  run: IRun,
  change: IQueuedChange["change"],
  keptWatchId?: string,
): Promise<ISendResult> {
  // Renamed before the delete, so a tab closing in between cannot send a later removal under the old id.
  if (keptWatchId && change.kind === "watchPut") {
    await takeOverWatchId(
      run.queryClient,
      run.identity,
      change.watchId,
      keptWatchId,
    );
  }
  await markSent(entry, run);
  return { done: true, keptWatchId };
}

async function sendOne(entry: IQueuedChange, run: IRun): Promise<ISendResult> {
  if (isQueuedWriteExpired(entry.queuedAt)) {
    await markRefused(entry, run, new Error("Queued too long"));
    return { done: true };
  }

  for (let failures = 0; ;) {
    const stop = await stopBeforeSend(entry, run);
    if (stop) return stop;

    const change = withKeptWatchId(entry.change, run.identity);
    const outcome = await sendChange(change);
    switch (outcome.kind) {
      case "sent": {
        const result = await completeSend(entry, run, change, outcome.watchId);
        await reportSkippedFields(run.queryClient, entry, outcome.skipped);
        return result;
      }
      case "refused":
        await markRefused(entry, run, outcome.error);
        return { done: true };
      case "offline":
        run.halted = true;
        run.lostNetwork = true;
        return { done: false };
      case "signedOut":
        run.halted = true;
        return { done: false };
      case "retry":
        failures += 1;
        if (failures >= MAX_ATTEMPTS) return { done: false };
        await wait(retryDelay(failures));
    }
  }
}

/** In order, and a change still retrying holds back the ones made after it. */
async function sendLane(entries: IQueuedChange[], run: IRun) {
  let remaining = entries;

  while (remaining.length > 0) {
    const [entry, ...rest] = remaining;
    const { done, keptWatchId } = await sendOne(entry, run);
    if (!done) return;

    remaining = rest;
    if (keptWatchId && entry.change.kind === "watchPut") {
      const madeId = entry.change.watchId;
      remaining = rest.map((next) => ({
        ...next,
        change: renameWatch(next.change, madeId, keptWatchId),
      }));
    }
  }
}

function lanesOf(changes: IQueuedChange[]) {
  const lanes = new Map<string, IQueuedChange[]>();
  for (const entry of changes) {
    if (entry.status !== "pending") continue;
    const lane = lanes.get(entry.lane);
    if (lane) lane.push(entry);
    else lanes.set(entry.lane, [entry]);
  }
  return [...lanes.values()];
}

function invalidateSettled(run: IRun) {
  for (const queryKey of [...run.settledAreas].flatMap(queryRootsOf)) {
    void run.queryClient.invalidateQueries({ queryKey });
  }
}

async function drainOnce(identity: string) {
  if (!bound || !onlineManager.isOnline()) return;
  // The lock is per account; a switch while waiting sends the new account's queue under its own lock.
  if (getCacheIdentity() !== identity) {
    drainRequested = true;
    return;
  }

  if (!(await canWriteAfterPurges(currentPurgeGeneration()))) {
    drainRequested = true;
    return;
  }
  const migrating = migrationPending(identity);
  const changes = await readQueuedChanges(identity);
  // An older pin still in the snapshot must reach the server before a newer unpin.
  const pendingLanes = lanesOf(
    migrating ||
      hasOldCardWrites(bound.queryClient) ||
      migrationPending(identity)
      ? changes.filter(({ change }) => areaOf(change) !== "cards")
      : changes,
  );
  if (pendingLanes.length === 0) {
    // Another tab may have sent what this one still shows as waiting.
    await refreshQueuedChanges();
    await dropRefused(bound.queryClient, refusalErrors, confirming);
    return;
  }

  // An ended session would send these as a guest; they wait for the same account to sign back in.
  const session = await bound.checkSession(identity);
  if (session === "unreachable") retryLaterOnFlakySignal();
  if (session !== "same") return;

  const run: IRun = {
    queryClient: bound.queryClient,
    identity,
    halted: false,
    lostNetwork: false,
    settledAreas: new Set(),
    savedCard: false,
  };
  // Settled, not all: a lane that throws must not release the lock while the others still send.
  const lanes = await Promise.allSettled(
    pendingLanes.map((lane) => sendLane(lane, run)),
  );
  await refreshQueuedChanges();

  if (run.limit) showLimitReached(run.limit);
  await dropRefused(run.queryClient, refusalErrors, confirming);
  // Its photos waited for the save, whichever trigger sent it.
  if (run.savedCard) afterCardSaved?.();
  invalidateSettled(run);
  if (run.lostNetwork) retryLaterOnFlakySignal();

  const failed = lanes.find((lane) => lane.status === "rejected");
  if (failed) throw failed.reason;
}

// Weak shop signal can drop requests while the browser still says online, so no `online` event would follow.
const FLAKY_SIGNAL_RETRY_MS = 30_000;
let flakyRetry: ReturnType<typeof setTimeout> | undefined;

function retryLaterOnFlakySignal() {
  if (flakyRetry || !onlineManager.isOnline()) return;

  flakyRetry = setTimeout(() => {
    flakyRetry = undefined;
    void sendQueuedChanges();
  }, FLAKY_SIGNAL_RETRY_MS);
}

async function drainUntilSettled() {
  try {
    do {
      drainRequested = false;
      await withQueueLock(getCacheIdentity(), drainOnce);
    } while (drainRequested);
  } catch (error) {
    // Storage that cannot be read leaves the queue where it is for the next trigger.
    console.error("Failed to send queued list changes", error);
  } finally {
    drain = null;
  }
}

/** Called at start, on reconnect, on return to the app and after each new change; resolves when the queue settles. */
export function sendQueuedChanges(): Promise<void> {
  if (drain) {
    drainRequested = true;
    return drain;
  }

  drain = drainUntilSettled();
  return drain;
}

/** A form says these refusals itself; one already held stays held until whoever held it lets go. */
export function holdForForm(entryIds: string[]) {
  const added = entryIds.filter((id) => !confirming.has(id));
  for (const id of added) confirming.add(id);
  return () => {
    for (const id of added) confirming.delete(id);
  };
}

type SendNowOutcome =
  | { kind: "sent" }
  | { kind: "waiting" }
  | { kind: "refused"; error: unknown; discarded?: true };

/** For a form: sends what waits and tells how its own change ended, so a refusal can reopen the form. */
export async function sendNow(
  entryId: string,
  identity = getCacheIdentity(),
): Promise<SendNowOutcome> {
  const release = holdForForm([entryId]);
  try {
    await sendQueuedChanges();
  } finally {
    release();
  }

  const entry = getQueuedChanges().find((queued) => queued.id === entryId);
  if (identity !== getCacheIdentity())
    throw new Error("The account changed during confirmation");
  if (!entry) {
    const outcome = await readOutcome(entryId, identity);
    if (identity !== getCacheIdentity())
      throw new Error("The account changed during confirmation");
    if (outcome === "sent") return { kind: "sent" };
    if (!outcome) throw new Error("The change could not be confirmed");
    return { kind: "refused", error: new Error("Refused"), discarded: true };
  }
  if (entry.status === "pending") return { kind: "waiting" };

  // Refused in another tab, which kept the reason to itself.
  const error = refusalErrors.get(entryId) ?? new Error("Refused");
  refusalErrors.delete(entryId);
  return { kind: "refused", error };
}
