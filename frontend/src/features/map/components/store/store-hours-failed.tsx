"use client";

import { useTranslations } from "next-intl";

import LoadFailedLine from "@/components/custom/common/feedback/load-failed-line";
import { useStoreHoursRetry } from "@/components/custom/store-hours/store-hours-context";

/** An empty place would say this store has no known hours. */
export default function StoreHoursFailed() {
  const t = useTranslations("map.details");
  const retry = useStoreHoursRetry();

  if (!retry) return null;

  return (
    <LoadFailedLine
      message={t("hoursFailed")}
      onRetry={retry}
      className="justify-start px-0"
    />
  );
}
