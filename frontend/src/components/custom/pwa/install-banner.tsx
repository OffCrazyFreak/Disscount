"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { loadWindow } from "@/components/custom/modal/loading/load-window";
import { useTranslations } from "next-intl";
import Image from "next/image";
import { X, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { usePathname } from "@/i18n/navigation";
import useEverTrue from "@/hooks/state/use-ever-true";
import { cn } from "@/lib/utils";
import { useInstallPrompt } from "@/components/custom/pwa/use-install-prompt";
import { useIsInstallBannerHeld } from "@/components/custom/pwa/install-banner-hold";
import {
  installActionLabelKey,
  installPitchKey,
} from "@/components/custom/pwa/install-copy";
import {
  isInstallBannerSnoozed,
  snoozeInstallBanner,
} from "@/utils/browser/local-storage";

const InstallInstructionsSheet = dynamic(
  () =>
    loadWindow(
      () => import("@/components/custom/pwa/install-instructions-sheet"),
    ),
  { ssr: false },
);

export default function InstallBanner() {
  const t = useTranslations("common");
  const { canShowInstallUI, canInstall, platform, promptInstall } =
    useInstallPrompt();
  const [dismissed, setDismissed] = useState(true);
  const [instructionsOpen, setInstructionsOpen] = useState(false);
  const isGuideNeeded = useEverTrue(instructionsOpen);
  const isMap = usePathname() === "/map";
  const isHeld = useIsInstallBannerHeld();

  useEffect(() => {
    // On the client because it compares against Date.now(); starts dismissed so it cannot flash.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDismissed(isInstallBannerSnoozed());
    // Read again after a hold, because "Ne sada" on the push card snoozes this one too.
  }, [isHeld]);

  function handleDismiss() {
    setDismissed(true);
    snoozeInstallBanner();
  }

  async function handleInstall() {
    if (canInstall) {
      await promptInstall();
      return;
    }

    setInstructionsOpen(true);
  }

  if (dismissed || !canShowInstallUI || isHeld) return null;

  return (
    <>
      {/* Above the bottom nav, which owns the bottom strip below md, and below the sheet it opens. */}
      {/* On the map it sits above the credits and clear of the right side, where the controls and panel are. */}
      <div
        data-slot="install-banner"
        className={cn(
          "fixed inset-x-0 bottom-[var(--bottom-nav-total)] z-[var(--z-install-banner)] p-4 md:bottom-0 md:inset-x-auto md:right-4 md:max-w-sm",
          isMap &&
            "bottom-[calc(var(--bottom-nav-total)+2rem)] right-[3.25rem] md:right-auto md:left-0 md:bottom-10",
        )}
      >
        <div className="flex flex-col gap-3 rounded-xl border bg-card p-3 shadow-lg">
          <div className="flex items-center gap-3">
            <Image
              src="/brand/icons/icon-192.png"
              alt="PingAI"
              width={48}
              height={48}
              className="size-12 shrink-0 rounded-lg"
            />

            <p className="min-w-0 flex-1 text-sm leading-tight">
              {t(installPitchKey(platform))}
            </p>

            <Button
              size="icon"
              variant="ghost"
              onClick={handleDismiss}
              aria-label={t("install.close")}
              className="-mr-1 -mt-1 shrink-0"
            >
              <X aria-hidden="true" />
            </Button>
          </div>

          <Button className="w-full" onClick={handleInstall}>
            <Plus aria-hidden="true" className="size-4" />
            {t(installActionLabelKey(platform))}
          </Button>
        </div>
      </div>

      {isGuideNeeded && (
        <InstallInstructionsSheet
          open={instructionsOpen}
          onOpenChange={setInstructionsOpen}
          platform={platform}
        />
      )}
    </>
  );
}
