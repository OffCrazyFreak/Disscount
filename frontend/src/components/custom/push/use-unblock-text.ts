import { useTranslations } from "next-intl";

import { detectPlatform, detectStandalone } from "@/lib/pwa/install-platform";

/** Where the person allows notifications again; an installed app has no address bar to do it from. */
export function useUnblockText() {
  const t = useTranslations("push.blocked");

  return function unblockText(): string {
    if (detectStandalone()) return t("installedApp");

    const platform = detectPlatform();
    if (platform === "android") return t("android");

    return platform === "desktop" ? t("computer") : t("other");
  };
}
