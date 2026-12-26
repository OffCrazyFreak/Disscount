import { useTranslations } from "next-intl";

import BlockLoadingSpinner from "@/components/custom/common/feedback/block-loading-spinner";

interface IBellNoticeProps {
  titleId: string;
  isLoading?: boolean;
}

/** What the bell says before its answer, or without one. */
export default function BellNotice({
  titleId,
  isLoading = false,
}: IBellNoticeProps) {
  const t = useTranslations("common.notifications");

  return (
    <div
      id={titleId}
      className="flex items-center justify-center gap-2 p-6 text-center text-sm text-pretty text-muted-foreground"
    >
      {isLoading && <BlockLoadingSpinner size={16} />}
      {isLoading ? t("loading") : t("loadError")}
    </div>
  );
}
