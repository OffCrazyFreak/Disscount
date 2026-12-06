"use client";

import { WifiOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { useIsMutating } from "@tanstack/react-query";
import { useOnlineStatus } from "@/hooks/runtime/use-online-status";
import { isOfflineMutationKey } from "@/lib/offline/writes/offline-mutation-keys";
import { usePendingChangeCount } from "@/lib/offline/list-queue/use-queued-changes";

export default function OfflineIndicator() {
  const t = useTranslations("common");
  const isOnline = useOnlineStatus();
  // Card writes still wait as paused mutations; list and watchlist changes wait in their own queue.
  const pendingWrites =
    useIsMutating({
      predicate: (mutation) =>
        isOfflineMutationKey(mutation.options.mutationKey),
    }) + usePendingChangeCount();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed inset-x-0 top-0 z-[var(--z-offline)] flex items-center justify-center gap-2 bg-amber-500 px-3 py-1.5 text-center text-sm font-medium text-white"
    >
      <WifiOff className="size-4 shrink-0" />
      {pendingWrites > 0
        ? t("offline.indicatorPending", { count: pendingWrites })
        : t("offline.indicator")}
    </div>
  );
}
