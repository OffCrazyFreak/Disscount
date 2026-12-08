import type { QueryKey } from "@tanstack/react-query";

import { SHOPPING_LIST_QUERY_KEYS } from "@/lib/api/shopping-lists/keys";
import { WATCHLIST_QUERY_KEYS } from "@/lib/api/watchlist/keys";
import type { ChangeArea } from "@/lib/offline/queue/queued-change";

/** The cached queries a change in this area can touch, to cancel, layer or refetch them. */
export function queryRootsOf(area: ChangeArea): QueryKey[] {
  switch (area) {
    case "lists":
      return [SHOPPING_LIST_QUERY_KEYS.all, SHOPPING_LIST_QUERY_KEYS.itemsAll];
    case "watchlist":
      return [WATCHLIST_QUERY_KEYS.all];
  }
}
