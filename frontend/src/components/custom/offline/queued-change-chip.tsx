"use client";

import { Clock } from "lucide-react";
import { useTranslations } from "next-intl";

import type { QueuedChangeStatus } from "@/lib/offline/list-queue/queued-change";
import { openSyncSheet } from "@/lib/offline/sync/sync-ui-store";
import { cn } from "@/lib/utils";

interface IQueuedChangeChipProps {
  status: QueuedChangeStatus | undefined;
  className?: string;
}

const CHIP_CLASS =
  "inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap";

export default function QueuedChangeChip({
  status,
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

  // Opens the sheet that lists the refused change with "Odbaci promjenu".
  return (
    <button
      type="button"
      // The card's long press listens for pointer down, and would open its actions under the sheet.
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        // Rows are links or toggles; the chip must not open or tick them too.
        event.preventDefault();
        event.stopPropagation();
        openSyncSheet();
      }}
      // Above a row's stretched link, which would otherwise take the tap.
      className={cn(
        refusedClass,
        "relative z-20 cursor-pointer hover:bg-destructive/20",
      )}
    >
      {t("offline.changeRefused")}
    </button>
  );
}
