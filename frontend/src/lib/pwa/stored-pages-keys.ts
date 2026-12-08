import { DEFAULT_LOCALE, LOCALES, type AppLocale } from "@/i18n/locales";

/** One cache per build, so a stored page always matches the chunks the same deploy serves. */
export const STORED_PAGES_CACHE_PREFIX = "stored-pages-";

// Kept across builds and sign-outs: which languages this device uses, so a new build stores only those.
export const STORED_PAGE_LOCALES_CACHE = "stored-page-locales";

export const STORE_PAGES_MESSAGE = "store-pages";

export interface IStorePagesMessage {
  type: typeof STORE_PAGES_MESSAGE;
  locale: AppLocale;
}

export function isStorePagesMessage(data: unknown): data is IStorePagesMessage {
  if (typeof data !== "object" || data === null) return false;

  const { type, locale } = data as Partial<IStorePagesMessage>;
  return type === STORE_PAGES_MESSAGE && LOCALES.includes(locale as AppLocale);
}

/** The address prefix of a language; the default one has none. */
export function localePrefix(locale: AppLocale): string {
  return locale === DEFAULT_LOCALE ? "" : `/${locale}`;
}

export function isStoredPagesCache(name: string): boolean {
  return (
    name.startsWith(STORED_PAGES_CACHE_PREFIX) ||
    name === STORED_PAGE_LOCALES_CACHE
  );
}
