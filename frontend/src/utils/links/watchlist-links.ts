export const WATCHLIST_HREF = "/watchlist";

/** Names the shop whose offers the watchlist page shows first. */
export const WATCHLIST_SHOP_PARAM = "shop";

export function watchlistShopHref(chain: string) {
  return { pathname: WATCHLIST_HREF, query: { [WATCHLIST_SHOP_PARAM]: chain } };
}
