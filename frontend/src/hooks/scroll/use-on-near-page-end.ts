"use client";

import { useEffect } from "react";

import { isNearPageEnd } from "@/utils/ui/scroll";

/** `checkAtOnce` also fires on a page too short to scroll, which no scroll would ever reach. */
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
