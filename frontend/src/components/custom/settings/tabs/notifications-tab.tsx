"use client";

import { Mail } from "lucide-react";
import { useTranslations } from "next-intl";

import { StaggerChildren } from "@/components/custom/animation/stagger-children";
import SettingsSection from "@/components/custom/settings/ui/settings-section";
import PushSettings from "@/components/custom/settings/components/push-settings";
import NotificationSwitchRow from "@/components/custom/settings/components/notification-switch-row";

const SWITCHES = [
  {
    name: "notificationsEmail",
    labelKey: "notifications.email.label",
    descriptionKey: "notifications.email.description",
    comingSoon: true,
  },
  {
    name: "newsletter",
    labelKey: "notifications.newsletter.label",
    descriptionKey: "notifications.newsletter.description",
    comingSoon: true,
  },
  {
    name: "feedbackContact",
    labelKey: "notifications.feedback.label",
    descriptionKey: "notifications.feedback.description",
  },
] as const;

interface INotificationsTabProps {
  /** Not in onboarding, which saves everything at the end and comes before the first watched product. */
  showPush?: boolean;
}

export default function NotificationsTab({
  showPush = false,
}: INotificationsTabProps) {
  const t = useTranslations("settings");

  return (
    <>
      {showPush && <PushSettings />}

      <SettingsSection
        icon={Mail}
        label={t("notifications.emailSection")}
        hint={t("notifications.hint")}
      >
        <StaggerChildren className="divide-y">
          {SWITCHES.map((item) => (
            <NotificationSwitchRow
              key={item.name}
              name={item.name}
              label={t(item.labelKey)}
              description={t(item.descriptionKey)}
              comingSoon={"comingSoon" in item}
            />
          ))}
        </StaggerChildren>
      </SettingsSection>
    </>
  );
}
