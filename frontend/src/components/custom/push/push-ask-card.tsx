"use client";

import { useEffect, useId, useState, type KeyboardEvent } from "react";
import { useTranslations } from "next-intl";
import { Check } from "lucide-react";
import { toast } from "sonner";

import { useUnblockText } from "@/components/custom/push/use-unblock-text";
import {
  useInstallBannerHold,
  useIsInstallBannerHeld,
} from "@/components/custom/pwa/install-banner-hold";
import InstallInstructionsSheet from "@/components/custom/pwa/install-instructions-sheet";
import { Button } from "@/components/ui/button";
import { usePathname } from "@/i18n/navigation";
import { watchlistService } from "@/lib/api";
import { setAskCardState, useIsAskAfterWatch } from "@/lib/push/ask-card-state";
import { countPushEvent } from "@/lib/push/count-push-event";
import { usePush } from "@/lib/push/use-push";
import {
  dismissPushCard,
  isPushCardDismissed,
  snoozeInstallBanner,
} from "@/utils/browser/local-storage";

const HOLD_KEY = "push-card";

/** Asks once per device, after the first watched product, before the browser asks its own question. */
export default function PushAskCard() {
  const t = useTranslations("push");
  const addedText = useTranslations("products")("watchlistModal.toast.added");
  const titleId = useId();
  const push = usePush();
  const unblockText = useUnblockText();
  const isAfterWatch = useIsAskAfterWatch();
  // The map needs the whole screen, and whoever is turning a message off should not be asked for another.
  const isQuietPage = ["/map", "/unsubscribe"].includes(usePathname());

  // Starts dismissed, so it cannot flash before this device's answer is read.
  const [isDismissed, setIsDismissed] = useState(true);
  const [isBusy, setIsBusy] = useState(false);
  const [isGuideOpen, setIsGuideOpen] = useState(false);

  const needsHomeScreen = push.support === "needsHomeScreen";
  const isUndecidedHere =
    push.isOn === null
      ? push.permission !== "denied"
      : push.isOn && push.permission === "default";
  const mayAsk =
    !isDismissed &&
    !isQuietPage &&
    push.isOffered &&
    (needsHomeScreen
      ? push.isOn !== false
      : push.support === "ready" && isUndecidedHere);

  const { data: watches } = watchlistService.useGetCurrentUserWatchlist({
    enabled: mayAsk,
  });
  const isShown = mayAsk && (watches?.length ?? 0) > 0;
  const isPlaceTaken = useIsInstallBannerHeld(HOLD_KEY);
  // With the watched products unknown, the card may never come, and the toast has to speak.
  const canShow = mayAsk && watches !== undefined && !isPlaceTaken;
  useInstallBannerHold(HOLD_KEY, isShown);

  useEffect(() => {
    // On the client because storage is; the install banner does the same.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIsDismissed(isPushCardDismissed());
  }, []);

  useEffect(() => {
    setAskCardState({ isWaiting: canShow });

    return () => setAskCardState({ isWaiting: false, isAfterWatch: false });
  }, [canShow]);

  useEffect(() => {
    if (isShown) countPushEvent("asked");
  }, [isShown]);

  function dismiss() {
    dismissPushCard();
    // On an iPhone both ask for the same thing, so one "no" is enough.
    if (needsHomeScreen) snoozeInstallBanner();
    setIsDismissed(true);
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key === "Escape") dismiss();
  }

  async function turnOn() {
    setIsBusy(true);
    const outcome = await push.turnOn("CARD");
    setIsBusy(false);

    if (outcome === "blocked") toast.error(unblockText());
    if (outcome === "failed") toast.error(t("status.failed"));
  }

  const isVisible = isShown && !isPlaceTaken;
  const text = needsHomeScreen ? t("status.needsHomeScreen") : t("card.text");

  return (
    <>
      {/* Mounted before the card, because a screen reader hears only what changes in a region it knows. */}
      <p role="status" className="sr-only">
        {isVisible &&
          [isAfterWatch && addedText, t("card.title"), text]
            .filter(Boolean)
            .join(". ")}
      </p>

      {isVisible && (
        <section
          data-slot="push-card"
          aria-labelledby={titleId}
          onKeyDown={handleKeyDown}
          className="fixed inset-x-0 bottom-[var(--bottom-nav-total)] z-[var(--z-install-banner)] p-4 md:inset-x-auto md:right-4 md:bottom-0 md:max-w-sm"
        >
          <div className="flex flex-col gap-3 rounded-xl border bg-card p-4 shadow-lg">
            <div className="space-y-1">
              {isAfterWatch && (
                <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                  <Check
                    aria-hidden="true"
                    className="size-4 shrink-0 text-primary"
                  />
                  {addedText}
                </p>
              )}

              <p id={titleId} className="font-semibold">
                {t("card.title")}
              </p>
              <p className="text-sm">{text}</p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" onClick={dismiss} disabled={isBusy}>
                {t("card.notNow")}
              </Button>

              {needsHomeScreen ? (
                <Button onClick={() => setIsGuideOpen(true)}>
                  {t("showHow")}
                </Button>
              ) : (
                <Button onClick={() => void turnOn()} disabled={isBusy}>
                  {t("card.turnOn")}
                </Button>
              )}
            </div>
          </div>
        </section>
      )}

      <InstallInstructionsSheet
        open={isGuideOpen}
        onOpenChange={setIsGuideOpen}
        platform="ios"
      />
    </>
  );
}
