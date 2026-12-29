export const OFFLINE_PAGE_PATH = "/offline";

// A cashier asks for a card with no signal, so the wallet opens however long since its last visit.
export const WALLET_PAGE_PATH = "/digital-cards";

export const SHOPPING_LISTS_PAGE_PATH = "/shopping-lists";

// One copy stands in for every list, so it reads the list id from the address it is served at.
export const SAVED_LIST_PAGE_PATH = "/shopping-lists/saved";

export const WATCHLIST_PAGE_PATH = "/watchlist";

// Its saved map squares last 14 days, so the page that draws them must outlast the 24 hour page cache.
const MAP_PAGE_PATH = "/map";

interface IStoredPage {
  path: string;
  /** Addresses this page stands in for offline, without the language prefix. */
  serves: RegExp;
}

/** No account data, since one copy serves everyone; each page reads its data from IndexedDB after it loads. */
export const STORED_PAGES: IStoredPage[] = [
  { path: WALLET_PAGE_PATH, serves: /^\/digital-cards\/?$/ },
  { path: SHOPPING_LISTS_PAGE_PATH, serves: /^\/shopping-lists\/?$/ },
  { path: SAVED_LIST_PAGE_PATH, serves: /^\/shopping-lists\/[^/]+\/?$/ },
  { path: WATCHLIST_PAGE_PATH, serves: /^\/watchlist\/?$/ },
  { path: MAP_PAGE_PATH, serves: /^\/map\/?$/ },
];

// Under /products, because the navigation is drawn for the address and React compares it with the product's.
export const SAVED_PRODUCT_ID = "saved";

/** Product pages stay server-rendered for search engines, so this page only stands in when they fail to load. */
export const SAVED_PRODUCT_PAGE: IStoredPage = {
  path: `/products/${SAVED_PRODUCT_ID}`,
  serves: /^\/products\/[^/]+\/?$/,
};

export const SAVED_SEARCH_ID = "search-saved";

/** Search results are server-rendered for their query, so offline this page takes the query from the address. */
export const SAVED_SEARCH_PAGE: IStoredPage = {
  path: `/products/${SAVED_SEARCH_ID}`,
  serves: /^\/products\/?$/,
};

export function storedPageFor(pathname: string): IStoredPage | undefined {
  return STORED_PAGES.find((page) => page.serves.test(pathname));
}

/** Every stored page in one language; the landing page is there because the installed app starts on it. */
export function storedPageUrls(localePrefix: string): string[] {
  return [
    localePrefix || "/",
    `${localePrefix}${OFFLINE_PAGE_PATH}`,
    ...[...STORED_PAGES, SAVED_PRODUCT_PAGE, SAVED_SEARCH_PAGE].map(
      (page) => `${localePrefix}${page.path}`,
    ),
  ];
}
