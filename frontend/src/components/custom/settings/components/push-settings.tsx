"use client";

import { BellRing } from "lucide-react";
import { useTranslations } from "next-intl";

import PushHourRow from "@/components/custom/push/push-hour-row";
import PushSwitchRow from "@/components/custom/push/push-switch-row";
import SettingsSection from "@/components/custom/settings/ui/settings-section";
import { usePush } from "@/lib/push/use-push";

/** Apart from the rest of the tab, because these apply at once and the rest waits for "Spremi". */
export default function PushSettings() {
  const t = useTranslations("push");
  const label = useTranslations("settings")("tabs.notifications");
  const { isOffered, isOn } = usePush();

  if (!isOffered) return null;

  return (
    <SettingsSection icon={BellRing} label={label} hint={t("appliesAtOnce")}>
      <div className="divide-y">
        <PushSwitchRow description={t("description")} source="SETTINGS" />
        {isOn && <PushHourRow />}
      </div>
    </SettingsSection>
  );
}
