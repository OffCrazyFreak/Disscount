import type { Mutation, MutationKey, QueryClient } from "@tanstack/react-query";

import type { DigitalCardRequest } from "@/lib/api/types";
import { getCacheIdentity } from "@/lib/offline/cache/cache-identity";
import { orderAt, queueChange } from "@/lib/offline/queue/queue-change";
import type { OfflineChange } from "@/lib/offline/queue/queued-change";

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

export function hasOldCardWrites(queryClient: QueryClient) {
  return queryClient.getMutationCache().getAll().some(shouldPersistMutation);
}

/** Card writes saved by an older version move into the queue once, in the order they were made, so none is lost. */
export async function migrateCardMutations(queryClient: QueryClient) {
  // The restored writes belong to the account whose snapshot this is; a switch meanwhile leaves the rest to its purge.
  const identity = getCacheIdentity();
  const mutationCache = queryClient.getMutationCache();
  const waiting = mutationCache
    .getAll()
    .filter(shouldPersistMutation)
    .sort((a, b) => a.state.submittedAt - b.state.submittedAt);

  // Ordered by when each was made, so they go before any change made since the update.
  for (const [index, mutation] of waiting.entries()) {
    if (getCacheIdentity() !== identity) return;

    const change = changeOf(mutation);
    if (change) {
      await queueChange(queryClient, change, {
        queuedAt: mutation.state.submittedAt,
        order: orderAt(mutation.state.submittedAt, index),
      });
    }
    // One that cannot be read would otherwise stay saved forever.
    mutationCache.remove(mutation);
  }
}
