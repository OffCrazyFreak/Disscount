import { useTranslations } from "next-intl";

import { detectPlatform, detectStandalone } from "@/lib/pwa/install-platform";

/** Where the person allows notifications again; an installed app has no address bar to do it from. */
export function useUnblockText() {
  const t = useTranslations("push.blocked");

  return function unblockText(): string {
    const platform = detectPlatform();
    // An app that Chrome or Edge installed on a computer still asks the browser, not the device.
    if (detectStandalone()) {
      return platform === "desktop" ? t("other") : t("installedApp");
    }

    if (platform === "android") return t("android");

    return platform === "desktop" ? t("computer") : t("other");
  };
}
