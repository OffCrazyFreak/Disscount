"use client";

import { useEffect } from "react";

import { isNearPageEnd } from "@/utils/ui/scroll";

/**
 * Calls onNearEnd on each scroll that comes near the page end while enabled; `checkAtOnce` also calls it when a page
 * too short to scroll is already there.
 */
export function useOnNearPageEnd(
  onNearEnd: () => void,
  enabled: boolean,
  checkAtOnce = false,
) {
  useEffect(() => {
    if (!enabled) return;

    function onScroll() {
      if (isNearPageEnd()) onNearEnd();
    }

    if (checkAtOnce) onScroll();

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [onNearEnd, enabled, checkAtOnce]);
}
