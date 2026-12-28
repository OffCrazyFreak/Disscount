import { LOCALE_PREFIXES } from "../../i18n/locales";

const HOUR_SECONDS = 60 * 60;
const DAY_SECONDS = 24 * HOUR_SECONDS;

interface ICopiedPage {
  /** Next's `source` syntax, without the locale prefix. */
  path: string;
  /** How long an old copy may still open while Cloudflare fetches a new one behind it. */
  staleSeconds: number;
}

/** The same HTML for every visitor: a page that reads a cookie, a header or an account never belongs here. */
export const COPIED_PAGES: ICopiedPage[] = [
  { path: "/", staleSeconds: DAY_SECONDS },
  { path: "/products", staleSeconds: DAY_SECONDS },
  { path: "/categories", staleSeconds: DAY_SECONDS },
  { path: "/chains", staleSeconds: DAY_SECONDS },
  { path: "/map", staleSeconds: DAY_SECONDS },
  // Only the exact address: a list, /shopping-lists/:id, has its own private link.
  { path: "/shopping-lists", staleSeconds: DAY_SECONDS },
  { path: "/watchlist", staleSeconds: DAY_SECONDS },
  { path: "/digital-cards", staleSeconds: DAY_SECONDS },
  { path: "/statistics", staleSeconds: DAY_SECONDS },
  { path: "/privacy-policy", staleSeconds: DAY_SECONDS },
  { path: "/terms-of-service", staleSeconds: DAY_SECONDS },
  { path: "/data-deletion", staleSeconds: DAY_SECONDS },
  // These print prices, so an old copy ends sooner.
  { path: "/products/:id", staleSeconds: HOUR_SECONDS },
  { path: "/categories/:slug", staleSeconds: HOUR_SECONDS },
  { path: "/categories/:slug/:type", staleSeconds: HOUR_SECONDS },
  { path: "/chains/:slug", staleSeconds: HOUR_SECONDS },
];

const COPIED_PATHS = COPIED_PAGES.map(({ path }) => {
  const pattern = path === "/" ? "" : path.replace(/:[a-z]+/g, "[^/]+");

  return new RegExp(`^(?:/(?:${LOCALE_PREFIXES.join("|")}))?${pattern}/?$`);
});

/** Whether other visitors may have received the very same HTML of this page. */
export function isCopiedPage(pathname: string): boolean {
  return COPIED_PATHS.some((pattern) => pattern.test(pathname));
}
