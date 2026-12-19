"use client";

import { useTranslations } from "next-intl";

import { openSyncSheet } from "@/lib/offline/sync/sync-ui-store";
import { cn } from "@/lib/utils";

interface IQueuedChangeChipProps {
  isRefused: boolean;
  /** On a coloured card the pale chip would not read, so it turns white with red text. */
  onColor?: boolean;
  className?: string;
}

export default function QueuedChangeChip({
  isRefused,
  onColor = false,
  className,
}: IQueuedChangeChipProps) {
  const t = useTranslations("common");

  if (!isRefused) return null;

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
        "relative z-20 inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        onColor
          ? "bg-white text-red-700 ring-1 ring-red-700/35 hover:bg-red-50"
          : "bg-destructive/10 text-destructive hover:bg-destructive/20",
        className,
      )}
    >
      {t("offline.changeRefused")}
    </button>
  );
}
