"use client";

import { BellRing } from "lucide-react";
import { useTranslations } from "next-intl";

import PushHourRow from "@/components/custom/push/push-hour-row";
import PushSwitchRow from "@/components/custom/push/push-switch-row";
import SettingsSection from "@/components/custom/settings/ui/settings-section";
import WeeklyEmailDayRow from "@/components/custom/settings/components/weekly-email-day-row";
import WeeklyEmailSwitchRow from "@/components/custom/settings/components/weekly-email-switch-row";
import { usePush } from "@/lib/push/use-push";
import { useWeeklyEmail } from "@/lib/weekly-email/use-weekly-email";

interface IMessageSettingsProps {
  /** Not in onboarding, which comes before the first watched product and must not open the browser's question. */
  showPush: boolean;
}

/** Apart from the rest of the tab, because these apply at once and the rest waits for "Spremi". */
export default function MessageSettings({ showPush }: IMessageSettingsProps) {
  const t = useTranslations("push");
  const label = useTranslations("settings")("tabs.notifications");
  // The price worker sends both, so a site without push offers no weekly email either, but whoever has it can end it.
  const { isOffered, isOn } = usePush();
  const weeklyEmail = useWeeklyEmail();

  if (!isOffered && !weeklyEmail.isOn) return null;

  return (
    <SettingsSection icon={BellRing} label={label} hint={t("appliesAtOnce")}>
      <div className="divide-y">
        {showPush && isOffered && (
          <PushSwitchRow description={t("description")} source="SETTINGS" />
        )}
        {showPush && isOffered && isOn && <PushHourRow />}

        <WeeklyEmailSwitchRow />
        {weeklyEmail.isOn && <WeeklyEmailDayRow />}
      </div>
    </SettingsSection>
  );
}
