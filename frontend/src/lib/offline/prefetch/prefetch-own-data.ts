import type { QueryClient } from "@tanstack/react-query";

import { myDigitalCardsQueryOptions } from "@/lib/api/digital-cards/hooks";
import { currentUserShoppingListsQueryOptions } from "@/lib/api/shopping-lists/hooks";
import { SHOPPING_LIST_QUERY_KEYS } from "@/lib/api/shopping-lists/keys";
import type { ShoppingListDto } from "@/lib/api/types";
import {
  ANONYMOUS_IDENTITY,
  getCacheIdentity,
} from "@/lib/offline/cache/cache-identity";

// Edits on this device update the cache themselves, so the wait only delays changes made on another device.
const LISTS_STALE_MS = 5 * 60_000;

const DIGITAL_CARD_MUTATION_ROOT = ["digitalCards"];

// Cards change only when their owner edits them, which updates the cache on the spot.
const CARDS_STALE_MS = 60 * 60_000;

// A detail entry written after the fetch began came from its own fetch or a local edit, so it stays.
function seedListDetails(
  queryClient: QueryClient,
  lists: ShoppingListDto[],
  replaceSavedBefore: number,
) {
  for (const list of lists) {
    const key = SHOPPING_LIST_QUERY_KEYS.byId(list.id);
    const detail = queryClient.getQueryState(key);
    if (
      detail?.data !== undefined &&
      detail.dataUpdatedAt >= replaceSavedBefore
    ) {
      continue;
    }

    queryClient.setQueryData(key, list);
  }
}

async function prefetchLists(queryClient: QueryClient, identity: string) {
  const key = SHOPPING_LIST_QUERY_KEYS.me;
  const savedAt = queryClient.getQueryState(key)?.dataUpdatedAt;
  const fetchStartedAt = Date.now();

  await queryClient.prefetchQuery({
    ...currentUserShoppingListsQueryOptions(),
    staleTime: LISTS_STALE_MS,
  });

  // A sign-out while fetching purged this account's cache; its lists must not land in the next one's.
  if (getCacheIdentity() !== identity) return;

  // Read from the cache, which also holds any change queued after the answer arrived.
  const index = queryClient.getQueryState<ShoppingListDto[]>(key);
  if (!index?.data) return;

  // A local edit also moves the index's time, so only a real refetch may replace older saved pages.
  const wasRefetched =
    index.dataUpdatedAt !== savedAt && index.dataUpdatedAt >= fetchStartedAt;

  seedListDetails(queryClient, index.data, wasRefetched ? fetchStartedAt : 0);
}

async function prefetchCards(queryClient: QueryClient) {
  // The answer lacks an unsent card write and would wipe it from the wallet; the write refetches once it lands.
  if (queryClient.isMutating({ mutationKey: DIGITAL_CARD_MUTATION_ROOT }) > 0)
    return;

  await queryClient.prefetchQuery({
    ...myDigitalCardsQueryOptions(),
    staleTime: CARDS_STALE_MS,
  });
}

/** Saves the account's lists with their items and the card numbers, a few KB; card photos wait for the card. */
export async function prefetchOwnData(queryClient: QueryClient) {
  const identity = getCacheIdentity();
  if (identity === ANONYMOUS_IDENTITY) return;

  await Promise.allSettled([
    prefetchLists(queryClient, identity),
    prefetchCards(queryClient),
  ]);
}
