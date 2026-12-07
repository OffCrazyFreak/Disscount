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
  fetchedAt: number | undefined,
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

    // Without a fetch this run the copy may be old, so it is marked stale and the page refetches it when opened.
    queryClient.setQueryData(key, list, { updatedAt: fetchedAt });
    if (fetchedAt === undefined) {
      void queryClient.invalidateQueries({
        queryKey: key,
        refetchType: "none",
      });
    }
  }
}

function isIndexStale(queryClient: QueryClient) {
  const state = queryClient.getQueryState(SHOPPING_LIST_QUERY_KEYS.me);
  if (!state?.data || state.isInvalidated) return true;

  return Date.now() - state.dataUpdatedAt >= LISTS_STALE_MS;
}

async function prefetchLists(queryClient: QueryClient, identity: string) {
  // Decided before fetching, because a local edit also moves the index's time and would pass for a refetch.
  const willRefetch = isIndexStale(queryClient);
  const fetchStartedAt = Date.now();

  if (willRefetch) {
    await queryClient
      .fetchQuery(currentUserShoppingListsQueryOptions())
      .catch(() => undefined);
  }

  // A sign-out while fetching purged this account's cache; its lists must not land in the next one's.
  if (getCacheIdentity() !== identity) return;

  // Read from the cache, which also holds any change queued after the answer arrived.
  const index = queryClient.getQueryState<ShoppingListDto[]>(
    SHOPPING_LIST_QUERY_KEYS.me,
  );
  if (!index?.data) return;

  const wasRefetched =
    willRefetch &&
    index.status === "success" &&
    index.dataUpdatedAt >= fetchStartedAt;

  seedListDetails(
    queryClient,
    index.data,
    wasRefetched ? fetchStartedAt : 0,
    wasRefetched ? fetchStartedAt : undefined,
  );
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
