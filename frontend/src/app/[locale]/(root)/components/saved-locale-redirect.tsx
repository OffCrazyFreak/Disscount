"use client";

import { useEffect } from "react";
import { useLocale } from "next-intl";

import { useRouter } from "@/i18n/navigation";
import { readLocaleCookie } from "@/i18n/locale-cookie";
import { DEFAULT_LOCALE } from "@/i18n/locales";

/** The service worker serves `/` from its store without the server, so the saved-language redirect runs here. */
export default function SavedLocaleRedirect() {
  const locale = useLocale();
  const router = useRouter();

  useEffect(() => {
    const saved = readLocaleCookie();

    if (locale === DEFAULT_LOCALE && saved && saved !== DEFAULT_LOCALE) {
      // The query and hash carry URL actions such as an open modal, which the server redirect kept too.
      router.replace(`/${window.location.search}${window.location.hash}`, {
        locale: saved,
      });
    }
  }, [locale, router]);

  return null;
}
