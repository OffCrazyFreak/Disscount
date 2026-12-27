import { COPIED_PAGES } from "./copied-pages";
import { LOCALE_PREFIXES } from "../../i18n/locales";

const FRESH_SECONDS = 5 * 60;

const LOCALE_SOURCE = `/:locale(${LOCALE_PREFIXES.join("|")})?`;

/** Cloudflare deletes the copies carrying this tag after a deploy; both environments share one zone. */
export function pageCopyTag(origin: string): string {
  return `pages-${new URL(origin).hostname}`;
}

/** Only Cloudflare reads these. They do nothing until the cache rule in docs/INFRASTRUCTURE.md is on. */
export function pageCopyHeaders(origin: string) {
  return [
    {
      // Prerendered pages answer s-maxage of a year, so every page off the list needs its own refusal.
      source: "/((?!api/|_next/|.*\\..*).*)",
      headers: [{ key: "CDN-Cache-Control", value: "no-store" }],
    },
    ...COPIED_PAGES.map(({ path, staleSeconds }) => ({
      source: path === "/" ? LOCALE_SOURCE : `${LOCALE_SOURCE}${path}`,
      headers: [
        {
          key: "CDN-Cache-Control",
          value: `public, max-age=${FRESH_SECONDS}, stale-while-revalidate=${staleSeconds}`,
        },
        { key: "Cache-Tag", value: pageCopyTag(origin) },
      ],
    })),
  ];
}
