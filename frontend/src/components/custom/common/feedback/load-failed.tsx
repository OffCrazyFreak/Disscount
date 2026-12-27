"use client";

import { CloudAlert } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";

interface ILoadFailedProps {
  onRetry: () => void;
}

export default function LoadFailed({ onRetry }: ILoadFailedProps) {
  const t = useTranslations("common.loadFailed");

  return (
    <div role="alert" className="py-12 text-center">
      <CloudAlert
        aria-hidden="true"
        className="mx-auto mb-4 size-12 text-gray-400"
      />

      <h3 className="mb-2 text-lg font-semibold text-pretty text-foreground">
        {t("title")}
      </h3>

      <p className="mb-6 text-pretty text-gray-600">{t("description")}</p>

      <Button type="button" variant="outline" onClick={onRetry}>
        {t("retry")}
      </Button>
    </div>
  );
}
