"use client";

import { useLocale, useTranslations } from "next-intl";

import { cn } from "@/lib/utils";
import { formatRelativeTime } from "@/utils/format/date";
import { useOnlineStatus } from "@/hooks/runtime/use-online-status";
import { useCurrentMinute } from "@/hooks/runtime/use-current-minute";

interface ILastSyncedLabelProps {
  // React Query's `dataUpdatedAt` (epoch millis); 0 when there's no data yet.
  updatedAt: number;
  // A full message for the time, so each language can put it where it belongs.
  label?: (time: string) => string;
  className?: string;
}

export default function LastSyncedLabel({
  updatedAt,
  label,
  className,
}: ILastSyncedLabelProps) {
  const t = useTranslations("common");
  const locale = useLocale();
  const now = useCurrentMinute();
  const isOnline = useOnlineStatus();

  // Only meaningful while offline - when online the data is considered fresh.
  if (!now || !updatedAt || isOnline) return null;

  const time = formatRelativeTime(updatedAt, now, locale);

  return (
    <span className={cn("text-xs text-muted-foreground", className)}>
      {label ? label(time) : t("lastSynced.refreshed", { time })}
    </span>
  );
}
