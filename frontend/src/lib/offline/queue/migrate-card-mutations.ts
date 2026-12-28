import type { Mutation, MutationKey, QueryClient } from "@tanstack/react-query";

import type { DigitalCardRequest } from "@/lib/api/types";
import { getCacheIdentity } from "@/lib/offline/cache/cache-identity";
import { currentPurgeGeneration } from "@/lib/offline/cache/purge-gate";
import { QUEUED_WRITE_MAX_AGE_MS } from "../writes/queued-write-expiry";
import { insertLegacyChange, withQueueLock } from "./queue-store";
import { refreshQueuedChanges } from "./queue-state";
import {
  laneOf,
  orderAt,
  type OfflineChange,
} from "@/lib/offline/queue/queued-change";

// The keys older versions saved card writes under, before cards joined the queue.
const SAVE = JSON.stringify(["digitalCards", "save"]);
const DELETE = JSON.stringify(["digitalCards", "delete"]);
const PIN = JSON.stringify(["digitalCards", "pin"]);
const ARCHIVE = JSON.stringify(["digitalCards", "archive"]);

const LEGACY_KEYS = new Set([SAVE, DELETE, PIN, ARCHIVE]);

export function isLegacyCardWrite(mutationKey: MutationKey | undefined) {
  return LEGACY_KEYS.has(JSON.stringify(mutationKey));
}

/** Kept on disk until moved into the queue, so a closed app cannot lose one between restore and the move. */
export function shouldPersistMutation(mutation: Mutation) {
  return (
    isLegacyCardWrite(mutation.options.mutationKey) &&
    mutation.state.status === "pending"
  );
}

interface ICardVariables {
  id: string;
  data?: DigitalCardRequest;
  submitId?: string;
  pinned?: boolean;
  archived?: boolean;
}

function changeOf(mutation: Mutation): OfflineChange | undefined {
  const key = JSON.stringify(mutation.options.mutationKey);
  const variables = mutation.state.variables as ICardVariables | string;

  if (key === DELETE && typeof variables === "string") {
    return { kind: "cardDelete", cardId: variables };
  }
  if (typeof variables !== "object" || variables === null) return undefined;

  const cardId = variables.id;
  if (key === SAVE && variables.data) {
    return {
      kind: "cardPut",
      cardId,
      data: variables.data,
      // The old path saved a new card in the list too, so create and edit look alike; the PUT upserts either way.
      isNew: true,
      submitId: variables.submitId,
    };
  }
  if (key === PIN && variables.pinned !== undefined) {
    return { kind: "cardPin", cardId, pinned: variables.pinned };
  }
  if (key === ARCHIVE && variables.archived !== undefined) {
    return { kind: "cardArchive", cardId, archived: variables.archived };
  }
  return undefined;
}

// A restart can restore only the tail of a batch. Keep its position out of the key and card data out of receipts.
async function legacyId(
  identity: string,
  queuedAt: number,
  change: OfflineChange,
) {
  const bytes = new TextEncoder().encode(
    JSON.stringify([identity, queuedAt, change]),
  );
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return (
    "legacy:" +
    Array.from(new Uint8Array(digest), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("")
  );
}

export function hasOldCardWrites(queryClient: QueryClient) {
  return queryClient.getMutationCache().getAll().some(shouldPersistMutation);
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

function markMigration(identity: string, expiresAt?: number) {
  try {
    if (expiresAt !== undefined)
      localStorage.setItem(migrationKey(identity), String(expiresAt));
    else localStorage.removeItem(migrationKey(identity));
  } catch {
    // When storage is disabled the sender still checks this tab's mutation cache.
  }
}

/** Card writes saved by an older version move into the queue once, in the order they were made, so none is lost. */
export async function migrateCardMutations(queryClient: QueryClient) {
  const waiting = queryClient
    .getMutationCache()
    .getAll()
    .filter(shouldPersistMutation);
  if (!waiting.length) return;
  const latest = Math.max(...waiting.map((write) => write.state.submittedAt));
  markMigration(getCacheIdentity(), latest + QUEUED_WRITE_MAX_AGE_MS);
  const generation = currentPurgeGeneration();
  await withQueueLock(getCacheIdentity(), async (identity) => {
    if (
      identity !== getCacheIdentity() ||
      generation !== currentPurgeGeneration()
    )
      return;
    await migrateUnderLock(queryClient, identity, generation);
  });
}

async function migrateUnderLock(
  queryClient: QueryClient,
  identity: string,
  generation: number,
) {
  // The restored writes belong to the account whose snapshot this is; a switch meanwhile leaves the rest to its purge.

  const mutationCache = queryClient.getMutationCache();
  const waiting = mutationCache
    .getAll()
    .filter(shouldPersistMutation)
    .sort((a, b) => a.state.submittedAt - b.state.submittedAt);

  // Count identical taps from the end so a restored suffix keeps its original ids.
  const occurrences = new Map<string, number>();
  const entries = waiting.map((mutation) => {
    const change = changeOf(mutation);
    const queuedAt = mutation.state.submittedAt;
    const key = JSON.stringify([queuedAt, change]);
    occurrences.set(key, (occurrences.get(key) ?? 0) + 1);
    return { change, queuedAt, key };
  });

  // Ordered by when each was made, so they go before any change made since the update.
  for (const [index, { change, queuedAt, key }] of entries.entries()) {
    if (getCacheIdentity() !== identity) return;

    if (!change || !("cardId" in change)) continue;
    const remaining = occurrences.get(key)! - 1;
    occurrences.set(key, remaining);
    const order = orderAt(queuedAt, index);
    await insertLegacyChange(
      {
        id: `${await legacyId(identity, queuedAt, change)}:${remaining}`,
        identity,
        change,
        queuedAt,
        order,
        lane: laneOf(change),
        status: "pending",
      },
      generation,
    );
  }

  // Keep the entire batch in the snapshot until every entry has a durable slot.
  if (getCacheIdentity() !== identity) return;
  markMigration(identity);
  for (const mutation of waiting) mutationCache.remove(mutation);
  await refreshQueuedChanges();
}
