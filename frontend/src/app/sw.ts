import { defaultCache } from "@serwist/next/worker";
import type {
  PrecacheEntry,
  RuntimeCaching,
  SerwistGlobalConfig,
} from "serwist";
import {
  CacheableResponsePlugin,
  CacheFirst,
  ExpirationPlugin,
  NetworkOnly,
  Serwist,
  StaleWhileRevalidate,
} from "serwist";
import { ZXING_WASM_PATH_PREFIX } from "@/constants/scanner";
import { DEFAULT_LOCALE, LOCALES } from "@/i18n/locales";
import {
  DEPLOYMENT_PARAM_PATTERN,
  ignoreDeploymentParam,
} from "@/lib/pwa/deployment-param";
import {
  OFFLINE_PAGE_PATH,
  STORED_PAGES,
  storedPageFor,
} from "@/lib/pwa/precached-pages";
import { skipNoStore } from "@/lib/pwa/skip-no-store";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

const LOCALE_PREFIXES: string[] = LOCALES.filter(
  (locale) => locale !== DEFAULT_LOCALE,
);

function localePrefixOf(pathname: string): string {
  const segment = pathname.split("/")[1];
  return LOCALE_PREFIXES.includes(segment) ? `/${segment}` : "";
}

function storedPageUrlFor(url: URL): string | undefined {
  const prefix = localePrefixOf(url.pathname);
  const page = storedPageFor(url.pathname.slice(prefix.length) || "/");

  return page && `${prefix}${page.path}`;
}

function isPageDataRequest(request: Request): boolean {
  return (
    request.headers.get("RSC") === "1" &&
    request.headers.get("Next-Router-Prefetch") === null &&
    request.headers.get("Next-Router-Segment-Prefetch") === null
  );
}

const runtimeCaching: RuntimeCaching[] = [
  // Public price/product data: serve fast from cache, refresh in the background.
  {
    matcher: ({ url, request, sameOrigin }) =>
      sameOrigin &&
      request.method === "GET" &&
      url.pathname.startsWith("/api/cijene/"),
    handler: new StaleWhileRevalidate({
      cacheName: "cijene-api",
      plugins: [
        new CacheableResponsePlugin({ statuses: [0, 200] }),
        skipNoStore,
        new ExpirationPlugin({
          maxEntries: 200,
          maxAgeSeconds: 7 * 24 * 60 * 60,
        }),
      ],
    }),
  },
  // Authed data belongs to the React Query IndexedDB cache, never Cache Storage.
  {
    matcher: ({ url, sameOrigin }) =>
      sameOrigin && url.pathname.startsWith("/api/"),
    handler: new NetworkOnly(),
  },
  // ?q= variants and list addresses miss the precache; lie-fi at the till gives up quickly and opens the stored page.
  {
    matcher: ({ url, request, sameOrigin }) =>
      sameOrigin &&
      request.destination === "document" &&
      storedPageUrlFor(url) !== undefined,
    handler: new NetworkOnly({ networkTimeoutSeconds: 3 }),
  },
  // Precache keys carry no ?_rsc=, so offline a link to a stored page gets that page, and Next loads it in full.
  {
    matcher: ({ url, request, sameOrigin }) =>
      sameOrigin &&
      isPageDataRequest(request) &&
      storedPageUrlFor(url) !== undefined,
    handler: new NetworkOnly({
      networkTimeoutSeconds: 3,
      plugins: [
        {
          handlerDidError: async ({ request }) => {
            const storedUrl = storedPageUrlFor(new URL(request.url));
            return storedUrl ? serwist.matchPrecache(storedUrl) : undefined;
          },
        },
      ],
    }),
  },
  // The scanner's decoder, kept after first use for offline scans; the version in its path makes cache-first safe.
  {
    matcher: ({ url, request, sameOrigin }) =>
      sameOrigin &&
      request.method === "GET" &&
      url.pathname.startsWith(ZXING_WASM_PATH_PREFIX),
    handler: new CacheFirst({
      cacheName: "zxing-wasm",
      plugins: [
        new CacheableResponsePlugin({ statuses: [200] }),
        new ExpirationPlugin({ maxEntries: 1 }),
      ],
    }),
  },
  ...ignoreDeploymentParam(defaultCache),
];

const PAGE_PREFIXES = ["", ...LOCALE_PREFIXES.map((locale) => `/${locale}`)];

function isDocumentIn(request: Request, prefix: string): boolean {
  return (
    request.destination === "document" &&
    localePrefixOf(new URL(request.url).pathname) === prefix
  );
}

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  precacheOptions: {
    // The precache keys carry no ?dpl=; the first two are Serwist's defaults.
    ignoreURLParametersMatching: [
      /^utm_/,
      /^fbclid$/,
      DEPLOYMENT_PARAM_PATTERN,
    ],
  },
  // Off so a deploy waits for the reload the app offers, and the old worker keeps serving the chunks open tabs ask for.
  skipWaiting: false,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching,
  fallbacks: {
    // First match wins: a stored page's addresses get this build's copy of it, others the offline page.
    entries: PAGE_PREFIXES.flatMap((prefix) => [
      ...STORED_PAGES.map((page) => ({
        url: `${prefix}${page.path}`,
        matcher({ request }: { request: Request }) {
          return (
            isDocumentIn(request, prefix) &&
            storedPageUrlFor(new URL(request.url)) === `${prefix}${page.path}`
          );
        },
      })),
      {
        url: `${prefix}${OFFLINE_PAGE_PATH}`,
        matcher({ request }: { request: Request }) {
          return isDocumentIn(request, prefix);
        },
      },
    ]),
  },
});

serwist.addEventListeners();
