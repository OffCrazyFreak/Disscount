import { useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";

import { useUser } from "@/context/user-context";
import { usePushQuery } from "@/lib/api/push/hooks";
import { PUSH_QUERY_KEYS } from "@/lib/api/push/keys";
import {
  savePushDevice,
  setPushHour,
  turnPushOff,
} from "@/lib/api/push/queries";
import type { PushChoiceSource } from "@/lib/api/schemas/push/push";
import {
  showOnThisDevice,
  subscribeBrowser,
} from "@/lib/push/browser-subscription";
import { countPushEvent } from "@/lib/push/count-push-event";
import { PUSH_LOOK } from "@/lib/push/push-look";
import { pushSupport } from "@/lib/push/push-support";
import {
  askNotificationPermission,
  useNotificationPermission,
} from "@/lib/push/use-notification-permission";

/** The day the texts a person agrees to were last changed; saved with each choice (docs/PUSH.md). */
const PUSH_TEXT_VERSION = "2026-12-24";

/** undecided: the browser's question was closed without an answer, so it may be asked again. */
export type TurnOnOutcome = "on" | "blocked" | "undecided" | "failed";

/** The account's push switch and what this browser allows. */
export function usePush() {
  const t = useTranslations("push.confirmation");
  const locale = useLocale();
  const queryClient = useQueryClient();
  const { isAuthenticated } = useUser();
  const permission = useNotificationPermission();
  const { data } = usePushQuery({ enabled: isAuthenticated });
  const publicKey = isAuthenticated ? (data?.publicKey ?? null) : null;

  function reload() {
    return queryClient.invalidateQueries({ queryKey: PUSH_QUERY_KEYS.me });
  }

  async function turnOn(source: PushChoiceSource): Promise<TurnOnOutcome> {
    const answer = await askNotificationPermission();
    if (answer === "denied") return "blocked";
    if (answer === "default") return "undecided";
    if (!publicKey) return "failed";

    try {
      const address = await subscribeBrowser(publicKey);
      await savePushDevice({
        ...address,
        locale,
        choice: { source, textVersion: PUSH_TEXT_VERSION },
      });
    } catch {
      return "failed";
    }

    countPushEvent("turned-on");
    await reload();
    // It is on by now, so a message that cannot show is no failure.
    await showOnThisDevice(t("title"), {
      ...PUSH_LOOK,
      body: t("body"),
      lang: locale,
      tag: "pingai-on",
    }).catch(() => undefined);

    return "on";
  }

  async function turnOff() {
    await turnPushOff(locale, {
      source: "SETTINGS",
      textVersion: PUSH_TEXT_VERSION,
    });
    countPushEvent("turned-off");
    await reload();
  }

  async function setHour(hour: number) {
    await setPushHour(hour);
    await reload();
  }

  return {
    /** Signed in, and this site sends push. */
    isOffered: publicKey !== null,
    isOn: data?.isOn ?? null,
    hour: data?.hour ?? 12,
    // Null while rendering on the server, where nothing about the browser is known.
    support: publicKey === null ? null : pushSupport(),
    permission,
    /** This browser is allowed and saved, so messages reach it. */
    isReachable: permission === "granted" && data?.isDeviceSaved === true,
    turnOn,
    turnOff,
    setHour,
  };
}
