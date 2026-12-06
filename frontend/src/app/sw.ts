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
  SAVED_PRODUCT_PAGE,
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

function pathWithoutLocale(url: URL): string {
  return url.pathname.slice(localePrefixOf(url.pathname).length) || "/";
}

function storedPageUrlFor(url: URL): string | undefined {
  const page = storedPageFor(pathWithoutLocale(url));

  return page && `${localePrefixOf(url.pathname)}${page.path}`;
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
  // Page data for those addresses stays out of Cache Storage (list ids); offline Next then loads the address in full.
  {
    matcher: ({ url, request, sameOrigin }) =>
      sameOrigin &&
      request.headers.get("RSC") === "1" &&
      storedPageUrlFor(url) !== undefined,
    handler: new NetworkOnly({ networkTimeoutSeconds: 3 }),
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
    // First match wins: each stored page takes its own addresses, and the offline page takes the rest.
    entries: PAGE_PREFIXES.flatMap((prefix) => [
      ...[...STORED_PAGES, SAVED_PRODUCT_PAGE].map((page) => ({
        url: `${prefix}${page.path}`,
        matcher({ request }: { request: Request }) {
          return (
            isDocumentIn(request, prefix) &&
            page.serves.test(pathWithoutLocale(new URL(request.url)))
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
