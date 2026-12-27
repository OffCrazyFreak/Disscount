"use client";

import { KeyRound } from "lucide-react";
import { useTranslations } from "next-intl";

import LoadFailedLine from "@/components/custom/common/feedback/load-failed-line";
import SettingsSection from "@/components/custom/settings/ui/settings-section";

/** The password and linked account forms would otherwise say this account has neither. */
export default function SignInMethodsFailed() {
  const t = useTranslations("settings");

  return (
    <SettingsSection icon={KeyRound} label={t("security.credentials.label")}>
      <LoadFailedLine
        message={t("security.linked.loadFailed")}
        className="justify-start px-0"
      />
    </SettingsSection>
  );
}
