import { useEffect, useState } from "react";

import { usePush } from "@/lib/push/use-push";
import { useWeeklyEmail } from "@/lib/weekly-email/use-weekly-email";
import {
  dismissPushCard,
  dismissWeeklyEmailCard,
  isPushCardDismissed,
  isWeeklyEmailCardDismissed,
} from "@/utils/browser/local-storage";

/** homeScreen: an iPhone's browser, where push needs the installed app first. */
export type AskOffer = "push" | "homeScreen" | "weeklyEmail";

// Dismissed until this device's answer is read, so no card can flash before.
const UNREAD = { push: true, weeklyEmail: true };

/** What the card may ask this person on this device: push, or the weekly email only where push cannot work. */
export function useAskOffer() {
  const push = usePush();
  const weeklyEmail = useWeeklyEmail();
  const [dismissed, setDismissed] = useState(UNREAD);
  const [isResting, setIsResting] = useState(false);

  useEffect(() => {
    // On the client because storage is; the install banner does the same.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDismissed({
      push: isPushCardDismissed(),
      weeklyEmail: isWeeklyEmailCardDismissed(),
    });
  }, []);

  const offer = currentOffer();

  function currentOffer(): AskOffer | null {
    if (!push.isOffered || isResting) return null;

    const isBlocked = push.support === "ready" && push.permission === "denied";
    if (push.support === "unsupported" || isBlocked) return emailOffer();

    return dismissed.push ? null : pushOffer();
  }

  function emailOffer(): AskOffer | null {
    const isUndecided =
      push.isOn === null && weeklyEmail.isLoaded && weeklyEmail.isOn === null;

    return isUndecided && !dismissed.weeklyEmail ? "weeklyEmail" : null;
  }

  function pushOffer(): AskOffer | null {
    if (push.support === "needsHomeScreen") {
      return push.isOn === false ? null : "homeScreen";
    }

    const isUndecidedHere =
      push.isOn === null || (push.isOn && push.permission === "default");

    return push.support === "ready" && isUndecidedHere ? "push" : null;
  }

  function dismiss() {
    if (offer === "weeklyEmail") {
      dismissWeeklyEmailCard();
      setDismissed((all) => ({ ...all, weeklyEmail: true }));
      return;
    }

    dismissPushCard();
    setDismissed((all) => ({ ...all, push: true }));
  }

  /** Until the next visit, so a card never turns into another question under the same finger. */
  function rest() {
    setIsResting(true);
  }

  return { offer, dismiss, rest, push, weeklyEmail };
}
