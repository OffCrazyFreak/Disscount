import type { SerwistPlugin } from "serwist";

import { DEFAULT_LOCALE, LOCALES, type AppLocale } from "@/i18n/locales";
import {
  OFFLINE_PAGE_PATH,
  SAVED_PRODUCT_PAGE,
  STORED_PAGES,
  storedPageUrls,
} from "@/lib/pwa/precached-pages";
import {
  STORED_PAGES_CACHE_PREFIX,
  STORED_PAGE_LOCALES_CACHE,
  localePrefix,
} from "@/lib/pwa/stored-pages-keys";

const LOCALES_KEY = "/__stored-page-locales";

function hashOf(text: string): string {
  let hash = 5381;
  for (let index = 0; index < text.length; index++) {
    hash = (hash * 33) ^ text.charCodeAt(index);
  }
  return (hash >>> 0).toString(36);
}

/** Named after the build's precache list, which changes with every deploy. */
export function storedPagesCacheName(manifest: unknown): string {
  return `${STORED_PAGES_CACHE_PREFIX}${hashOf(JSON.stringify(manifest ?? []))}`;
}

export async function rememberedLocales(): Promise<AppLocale[]> {
  const cache = await caches.open(STORED_PAGE_LOCALES_CACHE);
  const saved = await cache.match(LOCALES_KEY);
  const locales: unknown = saved ? await saved.json().catch(() => []) : [];

  return Array.isArray(locales)
    ? LOCALES.filter((locale) => locales.includes(locale))
    : [];
}

async function rememberLocale(locale: AppLocale) {
  const locales = await rememberedLocales();
  if (locales.includes(locale)) return;

  const cache = await caches.open(STORED_PAGE_LOCALES_CACHE);
  await cache.put(LOCALES_KEY, Response.json([...locales, locale]));
}

/** Fetches each page fresh; one that fails is left out, and its address falls back to another stored page. */
export async function storePages(cacheName: string, locales: AppLocale[]) {
  const cache = await caches.open(cacheName);
  const urls = locales.flatMap((locale) =>
    storedPageUrls(localePrefix(locale)),
  );

  await Promise.all(
    urls.map(async (url) => {
      if (await cache.match(url)) return;

      const response = await fetch(url, { cache: "reload" }).catch(
        () => undefined,
      );
      if (response?.ok && !response.redirected) await cache.put(url, response);
    }),
  );
}

export async function storePagesFor(cacheName: string, locale: AppLocale) {
  await rememberLocale(locale);
  await storePages(cacheName, [locale]);
}

export async function deleteOtherBuildsPages(current: string) {
  const names = await caches.keys();

  await Promise.all(
    names
      .filter(
        (name) =>
          name.startsWith(STORED_PAGES_CACHE_PREFIX) && name !== current,
      )
      .map((name) => caches.delete(name)),
  );
}

function splitLocale(pathname: string): { locale: AppLocale; path: string } {
  const segment = pathname.split("/")[1] as AppLocale;
  const isPrefixed = segment !== DEFAULT_LOCALE && LOCALES.includes(segment);

  return isPrefixed
    ? { locale: segment, path: pathname.slice(segment.length + 1) || "/" }
    : { locale: DEFAULT_LOCALE, path: pathname };
}

/** The page that stands in for an address, without its language prefix. */
function standInPath(path: string): string {
  if (path === "/") return "/";

  const page = [...STORED_PAGES, SAVED_PRODUCT_PAGE].find((stored) =>
    stored.serves.test(path),
  );
  return page?.path ?? OFFLINE_PAGE_PATH;
}

/** The asked language first, then any language this device stored, so an address never ends in the browser's error. */
export async function matchStoredPage(
  cacheName: string,
  url: URL,
): Promise<Response | undefined> {
  const cache = await caches.open(cacheName);
  const { locale, path } = splitLocale(url.pathname);
  const standIn = standInPath(path);
  const order = [locale, ...LOCALES.filter((other) => other !== locale)];

  for (const candidate of order) {
    const prefix = localePrefix(candidate);
    const key = standIn === "/" ? prefix || "/" : `${prefix}${standIn}`;
    const stored = await cache.match(key);
    if (stored) return stored;
  }

  for (const candidate of order) {
    const offline = await cache.match(
      `${localePrefix(candidate)}${OFFLINE_PAGE_PATH}`,
    );
    if (offline) return offline;
  }
}

/** Serwist's own fallbacks read only the precache, which no longer holds the pages. */
export function storedPageFallback(cacheName: string): SerwistPlugin {
  return {
    handlerDidError: async ({ request }) =>
      request.destination === "document"
        ? matchStoredPage(cacheName, new URL(request.url))
        : undefined,
  };
}
