"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";

import { useUnblockText } from "@/components/custom/push/use-unblock-text";
import InstallInstructionsSheet from "@/components/custom/pwa/install-instructions-sheet";
import SettingRow from "@/components/custom/settings/ui/setting-row";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import type { PushChoiceSource } from "@/lib/api/schemas/push/push";
import { usePush, type TurnOnOutcome } from "@/lib/push/use-push";

interface IPushSwitchRowProps {
  description: string;
  source: PushChoiceSource;
}

/** The account's push switch. It applies at once, because the browser asks only right after a tap. */
export default function PushSwitchRow({
  description,
  source,
}: IPushSwitchRowProps) {
  const t = useTranslations("push");
  const id = useId();
  const push = usePush();
  const unblockText = useUnblockText();

  const [pendingChoice, setPendingChoice] = useState<boolean | null>(null);
  const [problem, setProblem] = useState<
    Exclude<TurnOnOutcome, "on"> | "offFailed" | null
  >(null);
  const [isGuideOpen, setIsGuideOpen] = useState(false);

  const isOn = push.isOn === true;
  const isBlocked = push.permission === "denied";
  const isReady = push.support === "ready" && !isBlocked;
  const isMissingHere = isOn && isReady && !push.isReachable;

  async function change(isWanted: boolean) {
    // Not `disabled` meanwhile, which would take the keyboard focus away.
    if (pendingChoice !== null) return;

    setPendingChoice(isWanted);
    setProblem(null);

    if (isWanted) {
      const outcome = await push.turnOn(isOn ? undefined : source);
      if (outcome !== "on") setProblem(outcome);
    } else {
      await push.turnOff(source).catch(() => setProblem("offFailed"));
    }

    setPendingChoice(null);
  }

  function statusText(): string | null {
    // First, because off can be chosen, and fail, where on cannot.
    if (problem === "offFailed") return t("status.offFailed");
    if (push.support === "unsupported") return t("status.unsupported");
    if (push.support === "needsHomeScreen") return t("status.needsHomeScreen");
    if (isBlocked) return unblockText();
    if (problem && problem !== "blocked") return t(`status.${problem}`);

    return isMissingHere ? t("status.missingHere") : null;
  }

  return (
    <div className="space-y-2 py-2">
      <SettingRow
        id={id}
        label={t("label")}
        description={description}
        control={
          <Switch
            checked={pendingChoice ?? isOn}
            onCheckedChange={(isWanted) => void change(isWanted)}
            disabled={pendingChoice === null && !isOn && !isReady}
            aria-labelledby={`${id}-label`}
            aria-describedby={`${id}-description ${id}-status`}
          />
        }
      />

      {/* Stays mounted, so a screen reader hears the line when it appears. */}
      <p id={`${id}-status`} role="status" className="text-xs">
        {statusText()}
      </p>

      {isMissingHere && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => void change(true)}
        >
          {t("allowHere")}
        </Button>
      )}

      {push.support === "needsHomeScreen" && (
        <>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setIsGuideOpen(true)}
          >
            {t("showHow")}
          </Button>

          <InstallInstructionsSheet
            open={isGuideOpen}
            onOpenChange={setIsGuideOpen}
            platform="ios"
          />
        </>
      )}
    </div>
  );
}
