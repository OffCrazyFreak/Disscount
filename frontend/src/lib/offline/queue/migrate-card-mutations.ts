import type { Mutation, MutationKey, QueryClient } from "@tanstack/react-query";

import { DIGITAL_CARD_QUERY_KEYS } from "@/lib/api/digital-cards/keys";
import type { DigitalCardDto, DigitalCardRequest } from "@/lib/api/types";
import { queueChange } from "@/lib/offline/queue/queue-change";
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

function changeOf(
  mutation: Mutation,
  cachedIds: Set<string>,
): OfflineChange | undefined {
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
      // A card the saved list lacks was made offline and never reached the server.
      isNew: !cachedIds.has(cardId),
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

/** Card writes saved by an older version move into the queue once, in the order they were made, so none is lost. */
export async function migrateCardMutations(queryClient: QueryClient) {
  const mutationCache = queryClient.getMutationCache();
  const waiting = mutationCache
    .getAll()
    .filter((mutation) => mutation.state.status === "pending")
    .sort((a, b) => a.state.submittedAt - b.state.submittedAt);

  const cachedIds = new Set(
    queryClient
      .getQueryData<DigitalCardDto[]>(DIGITAL_CARD_QUERY_KEYS.me)
      ?.map((card) => card.id),
  );

  for (const mutation of waiting) {
    const change = changeOf(mutation, cachedIds);
    if (!change) continue;

    await queueChange(queryClient, change, {
      queuedAt: mutation.state.submittedAt,
    });
    mutationCache.remove(mutation);
  }
}
