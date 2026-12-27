"use client";

import { CloudAlert } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { useRetryFailedLoads } from "@/lib/load-state/use-retry-failed-loads";

interface ILoadFailedProps {
  /** Left out, every failed load on the screen is repeated. */
  onRetry?: () => void;
  /** Adds that lists, cards and the like are still saved */
  isOwnData?: boolean;
}

export default function LoadFailed({
  onRetry,
  isOwnData = false,
}: ILoadFailedProps) {
  const t = useTranslations("common.loadFailed");
  const retryFailedLoads = useRetryFailedLoads();

  return (
    <div role="alert" className="py-12 text-center">
      <CloudAlert
        aria-hidden="true"
        className="mx-auto mb-4 size-12 text-gray-400"
      />

      <h3 className="mb-2 text-lg font-semibold text-pretty text-foreground">
        {t("title")}
      </h3>

      <p className="mb-6 text-pretty text-gray-600">
        {t(isOwnData ? "ownDataDescription" : "description")}
      </p>

      <Button
        type="button"
        variant="outline"
        onClick={onRetry ?? retryFailedLoads}
      >
        {t("retry")}
      </Button>
    </div>
  );
}
