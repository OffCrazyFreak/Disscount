"use client";

import { useState } from "react";
import { MonitorSmartphone } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { useInstallPrompt } from "@/components/custom/pwa/use-install-prompt";
import LazyInstallInstructionsSheet from "@/components/custom/pwa/lazy-install-instructions-sheet";
import useEverTrue from "@/hooks/state/use-ever-true";
import { isDesktopPlatform } from "@/components/custom/pwa/install-copy";

/** Plain copy covers the frame before client detection has run. */
export default function InstallPerk() {
  const t = useTranslations("common");
  const { ready, platform, canPromoteInstall, promptInstall, canInstall } =
    useInstallPrompt();
  const [instructionsOpen, setInstructionsOpen] = useState(false);
  const isGuideNeeded = useEverTrue(instructionsOpen);

  // Nothing to advertise to someone running the installed app, or inside a webview with nowhere to install it.
  if (ready && !canPromoteInstall) return null;

  const content = (
    <>
      <span className="size-11 md:size-16 shrink-0 grid place-items-center rounded-xl bg-primary/10 text-primary">
        <MonitorSmartphone aria-hidden="true" className="size-6 md:size-8" />
      </span>

      <span className="block min-w-0 flex-1 space-y-1">
        <span className="block font-semibold text-pretty">
          {t("install.perkTitle")}
        </span>
        <span className="block text-sm font-normal text-muted-foreground text-pretty">
          {isDesktopPlatform(platform)
            ? t("install.perkDesktop")
            : t("install.perkMobile")}
        </span>
      </span>
    </>
  );

  if (!ready) return <div className="flex items-center gap-4">{content}</div>;

  async function handleInstall() {
    if (canInstall) {
      await promptInstall();
      return;
    }

    setInstructionsOpen(true);
  }

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        className="h-auto w-full justify-start gap-4 whitespace-normal p-0 text-left"
        onClick={handleInstall}
      >
        {content}
      </Button>

      {isGuideNeeded && (
        <LazyInstallInstructionsSheet
          open={instructionsOpen}
          onOpenChange={setInstructionsOpen}
          platform={platform}
        />
      )}
    </>
  );
}
