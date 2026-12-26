import {
  useGetCurrentUserWatchlist,
  useGetWatchlistItemsByProductApiId,
  useWatchlistChanges,
} from "@/lib/api/watchlist/hooks";
import { putWatchlistItem } from "@/lib/api/watchlist/queries";

export { putWatchlistItem };

const watchlistService = {
  useGetCurrentUserWatchlist,
  useGetWatchlistItemsByProductApiId,
  useWatchlistChanges,
};

export default watchlistService;
