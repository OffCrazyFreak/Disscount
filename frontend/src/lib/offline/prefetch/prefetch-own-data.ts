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

// Cards change only when their owner edits them, which updates the cache on the spot.
const CARDS_STALE_MS = 60 * 60_000;

// An existing detail entry is fresher or holds queued changes, so only missing ones are filled from the index.
function seedListDetails(
  queryClient: QueryClient,
  lists: ShoppingListDto[],
  updatedAt: number | undefined,
) {
  for (const list of lists) {
    const key = SHOPPING_LIST_QUERY_KEYS.byId(list.id);
    if (queryClient.getQueryData(key) !== undefined) continue;

    queryClient.setQueryData(key, list, { updatedAt });
  }
}

async function prefetchLists(queryClient: QueryClient, identity: string) {
  await queryClient.prefetchQuery({
    ...currentUserShoppingListsQueryOptions(),
    staleTime: LISTS_STALE_MS,
  });

  // A sign-out while fetching purged this account's cache; its lists must not land in the next one's.
  if (getCacheIdentity() !== identity) return;

  // Read from the cache, which also holds any change queued after the answer arrived.
  const index = queryClient.getQueryState<ShoppingListDto[]>(
    SHOPPING_LIST_QUERY_KEYS.me,
  );
  if (index?.data)
    seedListDetails(queryClient, index.data, index.dataUpdatedAt);
}

/** Saves the account's lists with their items and the card numbers, a few KB; card photos wait for the card. */
export async function prefetchOwnData(queryClient: QueryClient) {
  const identity = getCacheIdentity();
  if (identity === ANONYMOUS_IDENTITY) return;

  await Promise.allSettled([
    prefetchLists(queryClient, identity),
    queryClient.prefetchQuery({
      ...myDigitalCardsQueryOptions(),
      staleTime: CARDS_STALE_MS,
    }),
  ]);
}
