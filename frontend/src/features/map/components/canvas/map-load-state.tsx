"use client";

import { useIsRestoring } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { useOnlineStatus } from "@/hooks/runtime/use-online-status";

interface IMapLoadStateProps {
  status: "pending" | "error" | "success";
  onRetry: () => void;
}

export default function MapLoadState({ status, onRetry }: IMapLoadStateProps) {
  const t = useTranslations("map.load");
  const isOnline = useOnlineStatus();
  const isRestoring = useIsRestoring();

  // Offline with no saved list, the first load would wait forever.
  if (status === "pending" && !isOnline && !isRestoring) {
    return (
      <p
        role="status"
        className="p-6 text-center text-sm text-muted-foreground"
      >
        {t("notSavedOffline")}
      </p>
    );
  }

  if (status === "error") {
    return (
      <div
        role="alert"
        className="flex flex-col items-center gap-3 p-6 text-center text-sm"
      >
        <p>{t("error")}</p>

        <Button type="button" variant="outline" onClick={onRetry}>
          {t("retry")}
        </Button>
      </div>
    );
  }

  return (
    <div
      role="status"
      className="flex items-center justify-center gap-2 p-6 text-sm text-muted-foreground"
    >
      <Loader2
        className="size-4 animate-spin motion-reduce:animate-none"
        aria-hidden="true"
      />
      {t("loading")}
    </div>
  );
}
