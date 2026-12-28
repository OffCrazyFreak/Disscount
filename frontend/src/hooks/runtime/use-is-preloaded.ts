"use client";

import { useEffect, useState } from "react";

import { whenIdle } from "@/utils/browser/when-idle";

/** Downloads code ahead of its first use; a failure stays silent, because nobody asked for it yet. */
export default function useIsPreloaded(
  load: () => Promise<unknown>,
  isWanted: boolean,
): boolean {
  const [isPreloaded, setIsPreloaded] = useState(false);

  useEffect(() => {
    if (!isWanted) return;

    return whenIdle(() => {
      load().then(
        () => setIsPreloaded(true),
        () => undefined,
      );
    });
  }, [load, isWanted]);

  return isPreloaded;
}
