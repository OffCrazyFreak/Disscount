import type {
  MutationScope,
  QueryClient,
  QueryKey,
} from "@tanstack/react-query";

import {
  deleteDigitalCard,
  saveDigitalCard,
  setDigitalCardArchived,
  setDigitalCardPinned,
} from "@/lib/api/digital-cards/queries";
import { DIGITAL_CARD_QUERY_KEYS } from "@/lib/api/digital-cards/keys";
import type { DigitalCardRequest } from "@/lib/api/types";
import {
  DIGITAL_CARD_MUTATION_SCOPE,
  OFFLINE_MUTATION_KEYS,
} from "@/lib/offline/writes/offline-mutation-keys";
import { CARD_WRITE_RETRY } from "@/lib/offline/writes/card-retry";
import { discardPhotosOfRefusedSave } from "@/lib/offline/card-photos/card-photo-outbox";
import {
  cardDeleteFailed,
  cardWriteFailed,
  type CardToastTranslator,
} from "@/lib/offline/writes/card-write-failed";

// A reload loses the inline mutationFn, so replays need these defaults registered first.
export function registerOfflineMutationDefaults(
  queryClient: QueryClient,
  tCards: CardToastTranslator,
) {
  function defineOfflineMutation<TVariables, TData>(
    mutationKey: QueryKey,
    mutationFn: (variables: TVariables) => Promise<TData>,
    invalidatedKeys: (variables: TVariables) => QueryKey[],
    // A reload loses mutate()'s onError; pass this only if call sites do not handle errors, or toasts double.
    onError?: (error: Error, variables: TVariables) => void | Promise<void>,
    // Persisted with the mutation; mutations sharing a scope replay one at a time.
    scope?: MutationScope,
  ) {
    queryClient.setMutationDefaults<TData, Error, TVariables>(mutationKey, {
      mutationFn,
      // Overrides the app's "always": these pause offline and are saved to disk to send later.
      networkMode: "online",
      ...(scope ? { scope } : {}),
      // A card write replayed from disk keeps the bounded retry of one started live.
      ...(scope === DIGITAL_CARD_MUTATION_SCOPE ? CARD_WRITE_RETRY : {}),
      ...(onError ? { onError } : {}),
      onSettled: (_data, _error, variables) => {
        for (const queryKey of invalidatedKeys(variables)) {
          queryClient.invalidateQueries({ queryKey });
        }
      },
    });
  }

  defineOfflineMutation(
    OFFLINE_MUTATION_KEYS.digitalCardSave,
    ({
      id,
      data,
    }: {
      id: string;
      data: DigitalCardRequest;
      submitId?: string;
    }) => saveDigitalCard(id, data),
    () => [DIGITAL_CARD_QUERY_KEYS.me],
    async (error, { id, submitId }) => {
      // Awaited, so the photo replay that follows the resumed saves no longer finds them.
      await discardPhotosOfRefusedSave(id, submitId).catch(() => undefined);
      cardWriteFailed(error, tCards);
    },
    DIGITAL_CARD_MUTATION_SCOPE,
  );

  defineOfflineMutation(
    OFFLINE_MUTATION_KEYS.digitalCardDelete,
    (id: string) => deleteDigitalCard(id),
    () => [DIGITAL_CARD_QUERY_KEYS.me],
    (error) => cardDeleteFailed(error, tCards),
    DIGITAL_CARD_MUTATION_SCOPE,
  );

  defineOfflineMutation(
    OFFLINE_MUTATION_KEYS.digitalCardPin,
    ({ id, pinned }: { id: string; pinned: boolean }) =>
      setDigitalCardPinned(id, pinned),
    () => [DIGITAL_CARD_QUERY_KEYS.me],
    (error) => cardWriteFailed(error, tCards),
    DIGITAL_CARD_MUTATION_SCOPE,
  );

  defineOfflineMutation(
    OFFLINE_MUTATION_KEYS.digitalCardArchive,
    ({ id, archived }: { id: string; archived: boolean }) =>
      setDigitalCardArchived(id, archived),
    () => [DIGITAL_CARD_QUERY_KEYS.me],
    (error) => cardWriteFailed(error, tCards),
    DIGITAL_CARD_MUTATION_SCOPE,
  );
}
