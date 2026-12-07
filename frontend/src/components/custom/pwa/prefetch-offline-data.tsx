"use client";

import { useEffect } from "react";
import { useIsRestoring, useQueryClient } from "@tanstack/react-query";

import { useOnlineStatus } from "@/hooks/runtime/use-online-status";
import { prefetchStoreData } from "@/lib/offline/prefetch/prefetch-store-data";

// After restore, so a saved copy counts, and when the page is idle, so it never competes with what is on screen.
export default function PrefetchOfflineData() {
  const queryClient = useQueryClient();
  const isRestoring = useIsRestoring();
  // A page opened offline saves the data once the connection is back.
  const isOnline = useOnlineStatus();

  useEffect(() => {
    if (isRestoring || !isOnline) return;

    const run = () => void prefetchStoreData(queryClient);

    if (typeof requestIdleCallback === "function") {
      const id = requestIdleCallback(run, { timeout: 10_000 });
      return () => cancelIdleCallback(id);
    }

    const id = setTimeout(run, 3_000);
    return () => clearTimeout(id);
  }, [isOnline, isRestoring, queryClient]);

  return null;
}
