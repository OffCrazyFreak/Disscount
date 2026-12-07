"use client";

import { useEffect } from "react";
import { useIsRestoring, useQueryClient } from "@tanstack/react-query";

import { isOffline } from "@/lib/api/query-client-defaults";
import { prefetchStoreData } from "@/lib/offline/prefetch/prefetch-store-data";

// After restore, so a saved copy counts, and when the page is idle, so it never competes with what is on screen.
export default function PrefetchStoreData() {
  const queryClient = useQueryClient();
  const isRestoring = useIsRestoring();

  useEffect(() => {
    if (isRestoring || isOffline()) return;

    const run = () => void prefetchStoreData(queryClient);

    if (typeof requestIdleCallback === "function") {
      const id = requestIdleCallback(run, { timeout: 10_000 });
      return () => cancelIdleCallback(id);
    }

    const id = setTimeout(run, 3_000);
    return () => clearTimeout(id);
  }, [isRestoring, queryClient]);

  return null;
}
