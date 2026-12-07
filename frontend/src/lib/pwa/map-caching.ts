import type { RuntimeCaching } from "serwist";
import {
  CacheableResponsePlugin,
  CacheFirst,
  ExpirationPlugin,
  NetworkFirst,
} from "serwist";

import {
  isMapRequest,
  skipEmptyBody,
  tileCacheKey,
  unversionedTileKey,
} from "@/lib/pwa/map-cache-keys";

const DAY_SECONDS = 24 * 60 * 60;

export const mapRuntimeCaching: RuntimeCaching[] = [
  {
    matcher: ({ url, request }) =>
      isMapRequest(url, request) && tileCacheKey(url) !== undefined,
    handler: new CacheFirst({
      cacheName: "map-tiles",
      matchOptions: { ignoreVary: true },
      plugins: [
        unversionedTileKey,
        new CacheableResponsePlugin({ statuses: [200] }),
        skipEmptyBody,
        new ExpirationPlugin({
          maxEntries: 500,
          maxAgeSeconds: 14 * DAY_SECONDS,
          purgeOnQuotaError: true,
        }),
      ],
    }),
  },
  // The style and tile index name the current planet build, so they come fresh whenever the network answers.
  {
    matcher: ({ url, request }) =>
      isMapRequest(url, request) &&
      (url.pathname.startsWith("/styles/") || url.pathname === "/planet"),
    handler: new NetworkFirst({
      cacheName: "map-style",
      networkTimeoutSeconds: 3,
      plugins: [
        new CacheableResponsePlugin({ statuses: [200] }),
        new ExpirationPlugin({
          maxEntries: 10,
          maxAgeSeconds: 90 * DAY_SECONDS,
        }),
      ],
    }),
  },
  {
    matcher: ({ url, request }) =>
      isMapRequest(url, request) &&
      (url.pathname.startsWith("/sprites/") ||
        url.pathname.startsWith("/fonts/")),
    handler: new CacheFirst({
      cacheName: "map-assets",
      plugins: [
        new CacheableResponsePlugin({ statuses: [200] }),
        new ExpirationPlugin({
          maxEntries: 60,
          maxAgeSeconds: 90 * DAY_SECONDS,
        }),
      ],
    }),
  },
];
