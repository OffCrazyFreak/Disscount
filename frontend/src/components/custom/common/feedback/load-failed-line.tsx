"use client";

import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { useRetryFailedLoads } from "@/lib/load-state/use-retry-failed-loads";
import { cn } from "@/lib/utils";

interface ILoadFailedLineProps {
  /** Names what is missing, where the place alone does not say it */
  message?: string;
  /** Left out, every failed load on the screen is repeated. */
  onRetry?: () => void;
  className?: string;
}

/** For a part of a page or a small window, where the full message would take too much room. */
export default function LoadFailedLine({
  message,
  onRetry,
  className,
}: ILoadFailedLineProps) {
  const t = useTranslations("common.loadFailed");
  const retryFailedLoads = useRetryFailedLoads();

  return (
    <div
      role="status"
      className={cn(
        "flex flex-wrap items-center justify-center gap-x-3 gap-y-2 p-2 text-sm text-gray-600",
        className,
      )}
    >
      <p className="text-pretty">{message ?? t("short")}</p>

      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={onRetry ?? retryFailedLoads}
      >
        {t("retry")}
      </Button>
    </div>
  );
}
