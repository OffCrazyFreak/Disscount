"use client";

import { RotateCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

interface IOfflineRetryButtonProps {
  className?: string;
}

export default function OfflineRetryButton({
  className,
}: IOfflineRetryButtonProps) {
  const t = useTranslations("common");

  return (
    <Button
      effect="shineHover"
      className={className}
      onClick={() => window.location.reload()}
    >
      <RotateCw className="size-4" />
      {t("offline.retry")}
    </Button>
  );
}
