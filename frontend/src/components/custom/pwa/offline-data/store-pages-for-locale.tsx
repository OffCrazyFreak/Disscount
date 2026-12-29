"use client";

import { useEffect } from "react";
import { useLocale } from "next-intl";

import type { AppLocale } from "@/i18n/locales";
import {
  STORE_PAGES_MESSAGE,
  type IStorePagesMessage,
} from "@/lib/pwa/stored-pages-keys";

// The worker stores the offline pages only in the languages this device uses, so it is told which one that is.
export default function StorePagesForLocale() {
  const locale = useLocale() as AppLocale;

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;

    const message: IStorePagesMessage = { type: STORE_PAGES_MESSAGE, locale };
    function reportLocale() {
      void navigator.serviceWorker.ready
        .then((registration) => registration.active?.postMessage(message))
        .catch(() => undefined);
    }

    reportLocale();
    // A language first opened offline gets its pages once the internet is back.
    window.addEventListener("online", reportLocale);
    navigator.serviceWorker.addEventListener("controllerchange", reportLocale);
    return () => {
      window.removeEventListener("online", reportLocale);
      navigator.serviceWorker.removeEventListener(
        "controllerchange",
        reportLocale,
      );
    };
  }, [locale]);

  return null;
}
