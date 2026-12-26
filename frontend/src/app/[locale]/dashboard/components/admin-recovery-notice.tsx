"use client";

import { useTranslations } from "next-intl";

import InboxNotice from "@/components/custom/common/feedback/inbox-notice";

interface IAdminRecoveryNoticeProps {
  email: string;
}

/** Shown once the proof dialog mailed a password link, as the dialog itself closes. */
export default function AdminRecoveryNotice({
  email,
}: IAdminRecoveryNoticeProps) {
  const t = useTranslations("settings");

  return (
    <InboxNotice
      title={t("security.recovery.title")}
      description={t("security.recovery.description")}
      email={email}
    />
  );
}
