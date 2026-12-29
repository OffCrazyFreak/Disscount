"use client";

import { useEffect } from "react";
import { useLocale } from "next-intl";
import { z } from "zod";

import type { AppLocale } from "@/i18n/locales";

type ZodLocaleModule = { default: () => Parameters<typeof z.config>[0] };

// One file per language, loaded alone, as z.locales would pull every zod locale into each route.
const ZOD_LOCALES: Record<AppLocale, () => Promise<ZodLocaleModule>> = {
  hr: () => import("zod/v4/locales/hr.js"),
  en: () => import("zod/v4/locales/en.js"),
  it: () => import("zod/v4/locales/it.js"),
  sl: () => import("zod/v4/locales/sl.js"),
  de: () => import("zod/v4/locales/de.js"),
};

/** z.config is process-global, so this only runs in the browser, never on a server handling several languages. */
export default function ZodLocale() {
  const locale = useLocale();

  useEffect(() => {
    let isCurrent = true;
    void ZOD_LOCALES[locale]()
      .then((module) => {
        if (isCurrent) z.config(module.default());
      })
      // Without it the messages stay in English until the next page load.
      .catch(() => undefined);

    return () => {
      isCurrent = false;
    };
  }, [locale]);

  return null;
}
