import { defaultCache } from "@serwist/next/worker";
import type {
  PrecacheEntry,
  RuntimeCaching,
  SerwistGlobalConfig,
} from "serwist";
import { NetworkOnly, Serwist, Strategy } from "serwist";
import { DEFAULT_LOCALE, LOCALES } from "@/i18n/locales";
import {
  askWithDeploymentParam,
  DEPLOYMENT_PARAM_PATTERN,
  ignoreDeploymentParam,
} from "@/lib/pwa/deployment-param";
import { storedPageUrls, storedPageFor } from "@/lib/pwa/precached-pages";
import {
  deleteOtherBuildsPages,
  installLocales,
  storePages,
  storePagesFor,
  storedPageFallback,
  storedPagesCacheName,
} from "@/lib/pwa/stored-pages";
import { isStorePagesMessage } from "@/lib/pwa/stored-pages-keys";
import { deleteRetiredMapCaches } from "@/lib/pwa/caching/map-cache-keys";
import { mapRuntimeCaching } from "@/lib/pwa/caching/map-caching";
import { keepWorkerScriptAddress } from "@/lib/pwa/worker-script-address";
import { priceApiCaching, savedPrices } from "@/lib/pwa/caching/price-caching";
import { openFromPush } from "@/lib/push/opening/open-from-push";
import { readPushContent } from "@/lib/push/push-content";
import { PUSH_LOOK } from "@/lib/push/push-look";
import {
  CAN_SHOW_PUSH_MESSAGE,
  isWorkerMessage,
} from "@/lib/push/worker-messages";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

// Filled in by serwist.config.mjs; empty in a build without a commit.
declare const __DEPLOYMENT_ID__: string;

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

// Named once: the build injects the whole list wherever this name appears.
const PRECACHE_ENTRIES = self.__SW_MANIFEST;

const STORED_PAGES_CACHE = storedPagesCacheName(PRECACHE_ENTRIES);

const fromNetworkOrStoredPage = new NetworkOnly({
  networkTimeoutSeconds: 3,
  plugins: [storedPageFallback(STORED_PAGES_CACHE)],
});

const STORED_PAGE_URLS = new Set(
  ["", ...LOCALE_PREFIXES.map((locale) => `/${locale}`)].flatMap(
    storedPageUrls,
  ),
);

const runtimeCaching: RuntimeCaching[] = [
  // A bare stored address opens from this device even online, which is instant on a slow connection.
  {
    matcher: ({ url, request, sameOrigin }) =>
      sameOrigin &&
      request.destination === "document" &&
      STORED_PAGE_URLS.has(url.pathname),
    handler: async (options) =>
      (await (
        await caches.open(STORED_PAGES_CACHE)
      ).match(options.url.pathname)) ?? fromNetworkOrStoredPage.handle(options),
  },
  // Public price data from cache first; not history, whose all-time URL ends on an old day, nor the search version.
  {
    matcher: ({ url, request, sameOrigin }) =>
      sameOrigin &&
      request.method === "GET" &&
      url.pathname.startsWith("/api/cijene/") &&
      url.pathname !== "/api/cijene/price-history" &&
      url.pathname !== "/api/cijene/search-version",
    handler: savedPrices(),
  },
  ...priceApiCaching,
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
  // Its address can hold the token of the link, which must not stay in Cache Storage.
  {
    matcher: ({ url, sameOrigin }) =>
      sameOrigin && /\/unsubscribe\/?$/.test(url.pathname),
    handler: new NetworkOnly(),
  },
  ...mapRuntimeCaching,
  ...ignoreDeploymentParam(defaultCache),
];

// Serwist's own fallbacks read only the precache; every strategy falls back to a stored page instead.
for (const rule of runtimeCaching) {
  if (rule.handler instanceof Strategy) {
    rule.handler.plugins.push(
      storedPageFallback(STORED_PAGES_CACHE),
      keepWorkerScriptAddress,
    );
  }
}

const serwist = new Serwist({
  precacheEntries: PRECACHE_ENTRIES,
  precacheOptions: {
    plugins: [
      keepWorkerScriptAddress,
      askWithDeploymentParam(__DEPLOYMENT_ID__),
    ],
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
});

serwist.addEventListeners();

// Installs only once the pages of the languages this device uses are stored, as the precache did for all five.
self.addEventListener("install", (event) => {
  event.waitUntil(
    installLocales(self.clients).then((locales) =>
      // Strict only when an older worker is there to keep serving its pages.
      storePages(STORED_PAGES_CACHE, locales, {
        mustStoreAll: self.registration.active !== null,
      }),
    ),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    Promise.all([
      deleteRetiredMapCaches(),
      deleteOtherBuildsPages(STORED_PAGES_CACHE),
    ]),
  );
});

self.addEventListener("message", (event) => {
  if (isWorkerMessage(event.data, CAN_SHOW_PUSH_MESSAGE)) {
    event.ports[0]?.postMessage(CAN_SHOW_PUSH_MESSAGE);
    return;
  }

  if (!isStorePagesMessage(event.data)) return;

  event.waitUntil(
    storePagesFor(STORED_PAGES_CACHE, event.data.locale, self.registration),
  );
});

self.addEventListener("push", (event) => {
  const { title, options, address } = readPushContent(
    event.data?.text(),
    self.location.origin,
  );

  event.waitUntil(
    self.registration.showNotification(title, {
      ...options,
      ...PUSH_LOOK,
      data: { address },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  // The message shown right after turning on has no address of its own.
  const address = event.notification.data?.address ?? self.location.origin;

  event.waitUntil(openFromPush(self.clients, address));
});
