import type { RuntimeCaching } from "serwist";
import {
  CacheableResponsePlugin,
  ExpirationPlugin,
  NetworkOnly,
  StaleWhileRevalidate,
} from "serwist";

import { skipNoStore } from "@/lib/pwa/caching/skip-no-store";

// Named here because the service worker is built without the public variables.
const PRICE_API_HOSTS = new Set(["api.pingai.eu", "api-dev.pingai.eu"]);

// History's all-time address ends on an old day, and an old version or freshness would hide a new import.
const NEVER_SAVED = new Set([
  "/v1/price-history",
  "/v1/search/version",
  "/v1/freshness",
]);

export function isPriceApi(url: URL): boolean {
  return PRICE_API_HOSTS.has(url.host) && url.pathname.startsWith("/v1/");
}

export function isSavedPrice(url: URL, method: string): boolean {
  return (
    method === "GET" &&
    isPriceApi(url) &&
    !NEVER_SAVED.has(url.pathname) &&
    // The files for shops without signal are kept apart from these 200 answers.
    !url.pathname.startsWith("/v1/offline/")
  );
}

/** Answers from the saved copy at once and refreshes it for the next time, for a week. */
export function savedPrices(): StaleWhileRevalidate {
  return new StaleWhileRevalidate({
    cacheName: "cijene-api",
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      skipNoStore,
      new ExpirationPlugin({
        maxEntries: 200,
        maxAgeSeconds: 7 * 24 * 60 * 60,
      }),
    ],
  });
}

/** Without the second rule, Serwist's own cross-origin rule would save the rest for an hour. */
export const priceApiCaching: RuntimeCaching[] = [
  {
    matcher: ({ url, request }) => isSavedPrice(url, request.method),
    handler: savedPrices(),
  },
  { matcher: ({ url }) => isPriceApi(url), handler: new NetworkOnly() },
];
