import { useMemo } from "react";
import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { isDeadListLink } from "@/lib/api/shopping-lists/is-dead-list-link";
import { SHOPPING_LIST_QUERY_KEYS } from "@/lib/api/shopping-lists/keys";
import { sharedListRefetchInterval } from "@/lib/api/shopping-lists/shared-list-polling";
import type { ShoppingListCopyRequest, ShoppingListDto } from "@/lib/api/types";
import {
  copyShoppingList,
  getAllUserShoppingListItems,
  getCurrentUserShoppingLists,
  getShoppingListById,
} from "@/lib/api/shopping-lists/queries";
import {
  ANONYMOUS_IDENTITY,
  getCacheIdentity,
} from "@/lib/offline/cache/cache-identity";
import {
  forgetGuestList,
  rememberGuestList,
} from "@/lib/offline/guest-lists/guest-list-store";
import { httpStatus } from "@/lib/offline/writes/failure-policy";
import { listChanges } from "@/lib/offline/list-queue/list-changes";
import {
  withQueuedItems,
  withQueuedList,
  withQueuedLists,
} from "@/lib/offline/list-queue/queue-cache";
import { queueReady } from "@/lib/offline/list-queue/queue-state";
import { useListHasPendingChanges } from "@/lib/offline/list-queue/use-queued-changes";

/** Creates, edits and deletes lists and items through the offline queue; each call resolves once stored. */
export function useListChanges() {
  const queryClient = useQueryClient();
  return useMemo(() => listChanges(queryClient), [queryClient]);
}

// Changes still in the queue are layered on every answer, so a refetch never hides them.
async function fetchListWithQueue(id: string): Promise<ShoppingListDto> {
  await queueReady();

  // Read before and after, so a list fetched for an account that signs out meanwhile is never kept as a guest's.
  const wasGuest = getCacheIdentity() === ANONYMOUS_IDENTITY;

  try {
    const list = await getShoppingListById(id);
    // A signed-out visitor only ever opens someone else's list through its link.
    if (wasGuest && getCacheIdentity() === ANONYMOUS_IDENTITY) {
      void rememberGuestList(list);
    }

    return withQueuedList(list, id) as ShoppingListDto;
  } catch (error) {
    // A list made on this device answers 404 until its create is sent.
    const queued =
      httpStatus(error) === 404 ? withQueuedList(undefined, id) : undefined;
    if (queued) return queued;
    // The same 404 the page treats as gone; a bare proxy 404 keeps the saved copy.
    if (isDeadListLink(error as Error)) void forgetGuestList(id);
    throw error;
  }
}

export function currentUserShoppingListsQueryOptions() {
  return queryOptions({
    queryKey: SHOPPING_LIST_QUERY_KEYS.me,
    queryFn: async () => {
      await queueReady();
      return withQueuedLists(await getCurrentUserShoppingLists());
    },
  });
}

// Shorter because several people can shop one list; a shared list polls so ticks show live.
function shoppingListByIdQueryOptions(id: string) {
  return queryOptions({
    queryKey: SHOPPING_LIST_QUERY_KEYS.byId(id),
    queryFn: () => fetchListWithQueue(id),
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });
}

function allUserShoppingListItemsQueryOptions() {
  return queryOptions({
    queryKey: SHOPPING_LIST_QUERY_KEYS.myItems,
    queryFn: async () => {
      await queueReady();
      return withQueuedItems(await getAllUserShoppingListItems());
    },
  });
}

export function useGetCurrentUserShoppingLists({
  enabled = true,
}: { enabled?: boolean } = {}) {
  return useQuery({ ...currentUserShoppingListsQueryOptions(), enabled });
}

// Explicit so opting out need not mint a ["shoppingLists", ""] entry shaped like a real one.
export function useGetShoppingListById(id: string, { enabled = true } = {}) {
  // Subscribed, because refetchInterval recomputes on render or update, and a sent change triggers neither.
  const isWritingLists = useListHasPendingChanges(id);

  return useQuery({
    ...shoppingListByIdQueryOptions(id),
    enabled: enabled && !!id && id !== "new",
    refetchInterval: (query) =>
      sharedListRefetchInterval(query, isWritingLists),
  });
}

function useInvalidateListsAndItems() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({
        queryKey: SHOPPING_LIST_QUERY_KEYS.all,
      }),
      queryClient.invalidateQueries({
        queryKey: SHOPPING_LIST_QUERY_KEYS.itemsAll,
      }),
    ]);
}

export function useCopyShoppingList() {
  const invalidate = useInvalidateListsAndItems();
  return useMutation<
    ShoppingListDto,
    Error,
    { id: string; data: ShoppingListCopyRequest }
  >({
    mutationFn: ({ id, data }) => copyShoppingList(id, data),
    // Owner decision 2026-12-07: once copied into the account, the guest copy goes.
    onSuccess: (_copy, { id }) => {
      void forgetGuestList(id);
    },
    onSettled: invalidate,
  });
}

export function useGetAllUserShoppingListItems({ enabled = true } = {}) {
  return useQuery({ ...allUserShoppingListItemsQueryOptions(), enabled });
}
