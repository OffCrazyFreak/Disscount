"use client";

import { useEffect, useId, useState, type KeyboardEvent } from "react";
import dynamic from "next/dynamic";
import { loadWindow } from "@/components/custom/modal/loading/load-window";
import { useTranslations } from "next-intl";
import { Check } from "lucide-react";
import { toast } from "sonner";

import { useAskOffer } from "@/components/custom/push/use-ask-offer";
import { useUnblockText } from "@/components/custom/push/use-unblock-text";
import {
  useInstallBannerHold,
  useIsInstallBannerHeld,
} from "@/components/custom/pwa/install-banner-hold";
import { Button } from "@/components/ui/button";
import useEverTrue from "@/hooks/state/use-ever-true";
import { usePathname } from "@/i18n/navigation";
import { watchlistService } from "@/lib/api";
import { setAskCardState, useIsAskAfterWatch } from "@/lib/push/ask-card-state";
import { countEvent } from "@/lib/analytics/count-event";
import { snoozeInstallBanner } from "@/utils/browser/local-storage";

const InstallInstructionsSheet = dynamic(
  () =>
    loadWindow(
      () => import("@/components/custom/pwa/install-instructions-sheet"),
    ),
  { ssr: false },
);

const HOLD_KEY = "push-card";

/** Asks once per device, after the first watched product, before the browser asks its own question. */
export default function PushAskCard() {
  const t = useTranslations("push");
  const tEmail = useTranslations("weeklyEmail");
  const addedText = useTranslations("products")("watchlistModal.toast.added");
  const titleId = useId();
  const ask = useAskOffer();
  const { offer, push, weeklyEmail } = ask;
  const unblockText = useUnblockText();
  const isAfterWatch = useIsAskAfterWatch();
  // The map needs the whole screen, and whoever is turning a message off should not be asked for another.
  const isQuietPage = ["/map", "/unsubscribe"].includes(usePathname());

  const [isBusy, setIsBusy] = useState(false);
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  const isGuideNeeded = useEverTrue(isGuideOpen);
  const mayAsk = offer !== null && !isQuietPage;

  const { data: watches } = watchlistService.useGetCurrentUserWatchlist({
    enabled: mayAsk,
  });
  const isShown = mayAsk && (watches?.length ?? 0) > 0;
  const isPlaceTaken = useIsInstallBannerHeld(HOLD_KEY);
  // With the watched products unknown, the card may never come, and the toast has to speak.
  const canShow = mayAsk && watches !== undefined && !isPlaceTaken;
  useInstallBannerHold(HOLD_KEY, isShown);

  useEffect(() => {
    setAskCardState({ isWaiting: canShow });

    return () => setAskCardState({ isWaiting: false, isAfterWatch: false });
  }, [canShow]);

  useEffect(() => {
    if (isShown && offer !== "weeklyEmail") countEvent("push-asked");
  }, [isShown, offer]);

  function dismiss() {
    ask.dismiss();
    // On an iPhone both ask for the same thing, so one "no" is enough.
    if (offer === "homeScreen") snoozeInstallBanner();
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key === "Escape") dismiss();
  }

  async function turnOnPush() {
    const outcome = await push.turnOn("CARD");

    if (outcome === "blocked") {
      ask.rest();
      toast.error(unblockText());
    }
    if (outcome === "failed") toast.error(t("status.failed"));
  }

  async function turnOnWeeklyEmail() {
    try {
      await weeklyEmail.turn(true, "CARD");
      toast.success(tEmail("card.done", { day: String(weeklyEmail.day) }));
    } catch {
      toast.error(tEmail("failed"));
    }
  }

  async function turnOn() {
    setIsBusy(true);
    await (offer === "weeklyEmail" ? turnOnWeeklyEmail() : turnOnPush());
    setIsBusy(false);
  }

  const isVisible = isShown && !isPlaceTaken;
  const { title, text } = words();

  function words() {
    if (offer === "weeklyEmail") {
      return { title: tEmail("card.title"), text: tEmail("card.text") };
    }

    return {
      title: t("card.title"),
      text:
        offer === "homeScreen" ? t("status.needsHomeScreen") : t("card.text"),
    };
  }

  return (
    <>
      {/* Mounted before the card, because a screen reader hears only what changes in a region it knows. */}
      <p role="status" className="sr-only">
        {isVisible &&
          [isAfterWatch && addedText, title, text].filter(Boolean).join(". ")}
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
                {title}
              </p>
              <p className="text-sm">{text}</p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" onClick={dismiss} disabled={isBusy}>
                {t("card.notNow")}
              </Button>

              {offer === "homeScreen" ? (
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

      {isGuideNeeded && (
        <InstallInstructionsSheet
          open={isGuideOpen}
          onOpenChange={setIsGuideOpen}
          platform="ios"
        />
      )}
    </>
  );
}
