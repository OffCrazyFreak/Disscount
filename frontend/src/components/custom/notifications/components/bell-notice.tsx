import { useTranslations } from "next-intl";

import LoadFailedLine from "@/components/custom/common/feedback/load-failed-line";
import BlockLoadingSpinner from "@/components/custom/common/feedback/block-loading-spinner";

interface IBellNoticeProps {
  titleId: string;
  /** Left out while loading. */
  onRetry?: () => void;
}

/** What the bell says before its answer, or without one. */
export default function BellNotice({ titleId, onRetry }: IBellNoticeProps) {
  const t = useTranslations("common.notifications");

  if (onRetry) {
    return (
      <div id={titleId} className="p-4">
        <LoadFailedLine message={t("loadError")} onRetry={onRetry} />
      </div>
    );
  }

  return (
    <div
      id={titleId}
      className="flex items-center justify-center gap-2 p-6 text-center text-sm text-pretty text-muted-foreground"
    >
      <BlockLoadingSpinner size={16} />
      {t("loading")}
    </div>
  );
}
