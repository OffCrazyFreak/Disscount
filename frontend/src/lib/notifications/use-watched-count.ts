import { useUser } from "@/context/user-context";
import { watchlistService } from "@/lib/api";
import { groupWatchlistItemsByProduct } from "@/lib/watchlist/watchlist-grouping-utils";

/** Undefined while unknown, because unknown is not zero: nobody may be told by mistake that they watch nothing. */
export function useWatchedCount({ enabled }: { enabled: boolean }) {
  const { isAuthenticated } = useUser();
  const { data } = watchlistService.useGetCurrentUserWatchlist({
    enabled: enabled && isAuthenticated,
  });

  return data && groupWatchlistItemsByProduct(data).length;
}
