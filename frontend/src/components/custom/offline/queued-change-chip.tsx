"use client";

import { Clock } from "lucide-react";
import { useTranslations } from "next-intl";

import type { QueuedChangeStatus } from "@/lib/offline/list-queue/queued-change";
import { cn } from "@/lib/utils";

interface IQueuedChangeChipProps {
  status: QueuedChangeStatus | undefined;
  /** Opens the list of unsent changes; without it the refused chip is plain text. */
  onRefusedClick?: () => void;
  className?: string;
}

const CHIP_CLASS =
  "inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap";

export default function QueuedChangeChip({
  status,
  onRefusedClick,
  className,
}: IQueuedChangeChipProps) {
  const t = useTranslations("common");

  if (status === "pending") {
    return (
      <span
        className={cn(CHIP_CLASS, "bg-muted text-muted-foreground", className)}
      >
        <Clock className="size-3" strokeWidth={2.5} aria-hidden="true" />
        {t("offline.changeQueued")}
      </span>
    );
  }

  if (status !== "failed") return null;

  const refusedClass = cn(
    CHIP_CLASS,
    "bg-destructive/10 text-destructive",
    className,
  );

  return onRefusedClick ? (
    <button
      type="button"
      onClick={onRefusedClick}
      className={cn(refusedClass, "hover:bg-destructive/20 cursor-pointer")}
    >
      {t("offline.changeRefused")}
    </button>
  ) : (
    <span className={refusedClass}>{t("offline.changeRefused")}</span>
  );
}
