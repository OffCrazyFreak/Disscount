"use client";

import { useTranslations } from "next-intl";

import BlockLoadingSpinner from "@/components/custom/common/feedback/block-loading-spinner";
import LoadFailedLine from "@/components/custom/common/feedback/load-failed-line";
import cijeneService from "@/lib/cijene-api";

export default function HealthStatus() {
  const t = useTranslations("statistics");
  const query = cijeneService.useHealthCheck();
  const { data: health, isLoading: healthLoading } = query;

  if (healthLoading) {
    return (
      <div className="flex items-center gap-2">
        <BlockLoadingSpinner size={16} />
        {t("health.checking")}
      </div>
    );
  }

  // An earlier answer says nothing about now, so it never stands in for a failed check.
  if (query.isError || query.isPaused) {
    return (
      <LoadFailedLine
        message={t("health.error")}
        onRetry={() => void query.refetch()}
        className="justify-start px-0"
      />
    );
  }

  return health ? (
    <div className="text-green-600" aria-live="polite">
      {t("health.available")}
    </div>
  ) : (
    <div className="text-red-700">{t("health.unavailable")}</div>
  );
}
