import { useUser } from "@/context/user-context";
import { useIsOnPreselectedShoppingList } from "@/features/products/hooks/use-preselected-list-membership";
import { watchlistService } from "@/lib/api";
import { isSameProduct } from "@/utils/links/product-id";

/** What the add to list and watch icons show for the signed-in user. */
export default function useSavedProductState(ean: string) {
  // Guarded on a session because /products is public, and a read would 401 for signed-out visitors.
  const { user } = useUser();
  const { data: watchlist = [] } = watchlistService.useGetCurrentUserWatchlist({
    enabled: !!user,
  });

  // Speaks for whichever list the modal will preselect: a drafted choice if there is one, the newest list otherwise.
  const isOnList = useIsOnPreselectedShoppingList(ean);

  return {
    isInWatchlist: watchlist.some((item) =>
      isSameProduct(item.productApiId, ean),
    ),
    isOnList,
  };
}
