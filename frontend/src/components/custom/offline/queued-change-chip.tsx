"use client";

import { useTranslations } from "next-intl";

import type { QueuedChangeStatus } from "@/lib/offline/list-queue/queued-change";
import { openSyncSheet } from "@/lib/offline/sync/sync-ui-store";
import { cn } from "@/lib/utils";

interface IQueuedChangeChipProps {
  status: QueuedChangeStatus | undefined;
  className?: string;
}

export default function QueuedChangeChip({
  status,
  className,
}: IQueuedChangeChipProps) {
  const t = useTranslations("common");

  if (status !== "failed") return null;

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
        "relative z-20 inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-medium whitespace-nowrap text-destructive hover:bg-destructive/20",
        className,
      )}
    >
      {t("offline.changeRefused")}
    </button>
  );
}
