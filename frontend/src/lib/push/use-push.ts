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
import type { PushChoiceSource, PushDto } from "@/lib/api/schemas/push/push";
import { sendSignal } from "@/lib/api/send-signal";
import { getCacheIdentity } from "@/lib/offline/cache/cache-identity";
import { saveOrQueue } from "@/lib/offline/queue/sending/save-or-queue";
import {
  markBrowserSaved,
  showOnThisDevice,
  subscribeBrowser,
} from "@/lib/push/browser-subscription";
import { countEvent } from "@/lib/analytics/count-event";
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

  /** Shown at once, because the server has said yes; its own answer follows. */
  function keep(change: Partial<PushDto>) {
    queryClient.setQueryData<PushDto>(
      PUSH_QUERY_KEYS.me,
      (push) => push && { ...push, ...change },
    );
    void queryClient.invalidateQueries({ queryKey: PUSH_QUERY_KEYS.me });
  }

  /** Without a source it only lets this browser in, which never undoes an "off" made elsewhere meanwhile. */
  async function turnOn(source?: PushChoiceSource): Promise<TurnOnOutcome> {
    const account = getCacheIdentity();

    try {
      const answer = await askNotificationPermission();
      if (answer === "denied") return "blocked";
      if (answer === "default") return "undecided";
      if (!publicKey) return "failed";

      const address = await subscribeBrowser(publicKey, {
        isKnown: data?.isDeviceSaved === true,
      });
      // The browser's question can stay open for long, and the yes belongs to whoever tapped.
      if (getCacheIdentity() !== account) return "failed";

      await savePushDevice({
        ...address,
        locale,
        choice: source && { source, textVersion: PUSH_TEXT_VERSION },
      });
      markBrowserSaved();
    } catch {
      return "failed";
    }

    if (!source) {
      // Asked again instead of assumed, because push may have been turned off elsewhere, and then nothing was saved.
      await queryClient.invalidateQueries({ queryKey: PUSH_QUERY_KEYS.me });
      return "on";
    }

    keep({ isOn: true, isDeviceSaved: true });
    countEvent("push-turned-on");
    // It is on by now, so a message that cannot show is no failure.
    await showOnThisDevice(t("title"), {
      ...PUSH_LOOK,
      body: t("body"),
      lang: locale,
      tag: "pingai-on",
    }).catch(() => undefined);

    return "on";
  }

  async function turnOff(source: PushChoiceSource) {
    await turnPushOff(locale, { source, textVersion: PUSH_TEXT_VERSION });
    keep({ isOn: false, isDeviceSaved: false });
    countEvent("push-turned-off");
  }

  async function setHour(hour: number) {
    await saveOrQueue(queryClient, { kind: "pushHourPut", hour }, async () => {
      await setPushHour(hour, sendSignal());
      keep({ hour });
    });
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
