import { COPIED_PAGES } from "./copied-pages";
import { LOCALE_PREFIXES } from "../../i18n/locales";

const FRESH_SECONDS = 5 * 60;

const LOCALE_SOURCE = `/:locale(${LOCALE_PREFIXES.join("|")})?`;

// Next answers these with something other than the page, and one stored answer would reach every visitor.
const NOT_A_PAGE_LOAD = ["rsc", "x-middleware-prefetch"].map((key) => ({
  type: "header" as const,
  key,
}));

/** Only Cloudflare reads these. They do nothing until the cache rule in docs/INFRASTRUCTURE.md is on. */
export const PAGE_COPY_HEADERS = [
  {
    // Prerendered pages answer s-maxage of a year, so every page off the list needs its own refusal.
    source: "/((?!api/|_next/|.*\\..*).*)",
    headers: [{ key: "CDN-Cache-Control", value: "no-store" }],
  },
  ...COPIED_PAGES.map(({ path, staleSeconds }) => ({
    source: path === "/" ? LOCALE_SOURCE : `${LOCALE_SOURCE}${path}`,
    missing: NOT_A_PAGE_LOAD,
    headers: [
      {
        key: "CDN-Cache-Control",
        value: `public, max-age=${FRESH_SECONDS}, stale-while-revalidate=${staleSeconds}`,
      },
    ],
  })),
];
