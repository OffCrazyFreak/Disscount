import { shoppingListService } from "@/lib/api";
import { isDeadListLink } from "@/lib/api/shopping-lists/is-dead-list-link";
import { hasLoadFailed } from "@/lib/load-state/has-load-failed";

/** One list for a window about it: its own answer, or the copy from the overview while that is missing. */
export function useKnownShoppingList(id: string, { enabled = true } = {}) {
  const query = shoppingListService.useGetShoppingListById(id, { enabled });
  const { data: overview } = shoppingListService.useGetCurrentUserShoppingLists(
    { enabled: false },
  );

  // Only a 404 means the list is gone; any other failure keeps what is known, as on the list page.
  const isGone = isDeadListLink(query.error);
  const saved = enabled ? overview?.find((list) => list.id === id) : undefined;
  const shoppingList = isGone ? null : (query.data ?? saved ?? null);

  return {
    shoppingList,
    isLoading: query.isLoading && !shoppingList,
    hasFailed: !shoppingList && !isGone && hasLoadFailed(query),
  };
}
