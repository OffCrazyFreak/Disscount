"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";

import LoadFailedLine from "@/components/custom/common/feedback/load-failed-line";
import SettingRow from "@/components/custom/settings/ui/setting-row";
import { Switch } from "@/components/ui/switch";
import { useWeeklyEmail } from "@/lib/weekly-email/use-weekly-email";

/** Applies at once, as the push switch beside it does. */
export default function WeeklyEmailSwitchRow() {
  const t = useTranslations("weeklyEmail");
  const id = useId();
  const { isLoaded, hasLoadFailed, retryLoad, isOn, turn } = useWeeklyEmail();
  const [pendingChoice, setPendingChoice] = useState<boolean | null>(null);
  const [hasFailed, setHasFailed] = useState(false);

  async function change(isWanted: boolean) {
    // Not `disabled` meanwhile, which would take the keyboard focus away.
    if (pendingChoice !== null) return;

    setPendingChoice(isWanted);
    setHasFailed(false);
    await turn(isWanted, "SETTINGS").catch(() => setHasFailed(true));
    setPendingChoice(null);
  }

  return (
    <div className="space-y-2 py-2">
      <SettingRow
        id={id}
        label={t("label")}
        description={t("description")}
        control={
          <Switch
            checked={pendingChoice ?? isOn === true}
            onCheckedChange={(isWanted) => void change(isWanted)}
            disabled={!isLoaded}
            aria-labelledby={`${id}-label`}
            aria-describedby={`${id}-description ${id}-status`}
          />
        }
      />

      {/* Stays mounted, so a screen reader hears the line when it appears. */}
      <p id={`${id}-status`} role="status" className="text-xs">
        {hasFailed && t("failed")}
      </p>

      {hasLoadFailed && (
        <LoadFailedLine
          message={t("loadFailed")}
          onRetry={retryLoad}
          className="justify-start px-0"
        />
      )}
    </div>
  );
}
