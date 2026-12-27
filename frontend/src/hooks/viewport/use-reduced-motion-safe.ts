"use client";

import { useMediaQuery } from "@/hooks/viewport/use-media-query";

export function useReducedMotionSafe(): boolean {
  return useMediaQuery("(prefers-reduced-motion: reduce)");
}
