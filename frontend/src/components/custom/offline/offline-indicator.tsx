"use client";

import { WifiOff } from "lucide-react";
import { useOnlineStatus } from "@/hooks/runtime/use-online-status";
import OfflineIndicatorMessage from "@/components/custom/offline/offline-indicator-message";

export default function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed inset-x-0 top-0 z-[var(--z-offline)] flex items-center justify-center gap-2 bg-amber-500 px-3 py-1.5 text-center text-sm font-medium text-white"
    >
      <WifiOff className="size-4 shrink-0" />
      <OfflineIndicatorMessage />
    </div>
  );
}
