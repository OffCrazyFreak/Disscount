import type { Mutation, MutationKey } from "@tanstack/react-query";

// Each key also needs its hook and a replay function in offline-mutations.ts; lists use lib/offline/list-queue.
export const OFFLINE_MUTATION_KEYS = {
  // Client-minted ids need no rewriting; DIGITAL_CARD_MUTATION_SCOPE runs these one at a time.
  digitalCardSave: ["digitalCards", "save"],
  digitalCardDelete: ["digitalCards", "delete"],
  digitalCardPin: ["digitalCards", "pin"],
  digitalCardArchive: ["digitalCards", "archive"],
} as const satisfies Record<string, MutationKey>;

export const DIGITAL_CARD_MUTATION_SCOPE = { id: "digitalCards" };

const OFFLINE_MUTATION_KEY_HASHES = new Set(
  Object.values(OFFLINE_MUTATION_KEYS).map((key) => JSON.stringify(key)),
);

export function isOfflineMutationKey(mutationKey: MutationKey | undefined) {
  return mutationKey !== undefined
    ? OFFLINE_MUTATION_KEY_HASHES.has(JSON.stringify(mutationKey))
    : false;
}

/** Card writes resend harmlessly by client-minted id, so one in flight is saved to send again. */
export function isInFlightCardWrite(mutation: Mutation) {
  return (
    mutation.state.status === "pending" &&
    mutation.options.scope?.id === DIGITAL_CARD_MUTATION_SCOPE.id
  );
}

// Off-allowlist writes just fail offline.
export function shouldPersistMutation(mutation: Mutation) {
  return (
    isOfflineMutationKey(mutation.options.mutationKey) &&
    (mutation.state.isPaused || isInFlightCardWrite(mutation))
  );
}
