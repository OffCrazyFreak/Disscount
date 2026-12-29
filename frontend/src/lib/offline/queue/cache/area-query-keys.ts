import type { QueryKey } from "@tanstack/react-query";

import { DIGITAL_CARD_QUERY_KEYS } from "@/lib/api/digital-cards/keys";
import { FAVORITE_STORE_QUERY_KEYS } from "@/lib/api/favorite-stores/keys";
import { NOTIFICATION_QUERY_KEYS } from "@/lib/api/notifications/keys";
import { PREFERENCE_QUERY_KEYS } from "@/lib/api/preferences/keys";
import { PUSH_QUERY_KEYS } from "@/lib/api/push/keys";
import { SHOPPING_LIST_QUERY_KEYS } from "@/lib/api/shopping-lists/keys";
import { USER_QUERY_KEYS } from "@/lib/api/users/keys";
import { WATCHLIST_QUERY_KEYS } from "@/lib/api/watchlist/keys";
import { WEEKLY_EMAIL_KEY } from "@/lib/api/weekly-email/queries";
import type { ChangeArea } from "@/lib/offline/queue/queued-change";

/** The cached queries a change in this area can touch, to cancel, layer or refetch them. */
export function queryRootsOf(area: ChangeArea): QueryKey[] {
  switch (area) {
    case "lists":
      return [SHOPPING_LIST_QUERY_KEYS.all, SHOPPING_LIST_QUERY_KEYS.itemsAll];
    case "watchlist":
      return [WATCHLIST_QUERY_KEYS.all, NOTIFICATION_QUERY_KEYS.all];
    case "cards":
      return [DIGITAL_CARD_QUERY_KEYS.me, NOTIFICATION_QUERY_KEYS.all];
    case "favorites":
      return [FAVORITE_STORE_QUERY_KEYS.all];
    case "settings":
      // The bell compares the prices of the pinned shops.
      return [
        USER_QUERY_KEYS.me,
        PREFERENCE_QUERY_KEYS.pinnedStores,
        PREFERENCE_QUERY_KEYS.pinnedPlaces,
        PUSH_QUERY_KEYS.me,
        WEEKLY_EMAIL_KEY,
        NOTIFICATION_QUERY_KEYS.all,
      ];
  }
}
