"use client";

import { useLayoutEffect, useRef } from "react";

import { cn } from "@/lib/utils";
import { CELL_DISC_CLASS } from "@/components/custom/bottom-nav/bottom-nav-classes";
import type { IndicatorOpacity } from "@/components/custom/bottom-nav/hooks/use-indicator-opacity";

const SLIDE_MS = 400;
// Overshoots by about 4%, like the spring it stands for.
const SLIDE_EASING = "cubic-bezier(0.3, 1.25, 0.5, 1)";

let lastLeft: number | null = null;

interface IBottomNavIndicatorProps {
  /** Where the fade starts and ends, from useIndicatorOpacity */
  opacity: IndicatorOpacity;
}

/** One cell renders it at a time, so it slides from where the last one was; Lucide has no filled icons. */
export default function BottomNavIndicator({
  opacity,
}: IBottomNavIndicatorProps) {
  const ref = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const disc = ref.current;
    if (!disc) return;

    const { left } = disc.getBoundingClientRect();
    const from = lastLeft;
    lastLeft = left;

    const isStill = from === null || from === left;
    if (isStill || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }

    disc.animate(
      [
        { transform: `translateX(${from - left}px)`, opacity: opacity.from },
        { transform: "none", opacity: opacity.to },
      ],
      { duration: SLIDE_MS, easing: SLIDE_EASING },
    );
    // Only a mount moves the disc, because each cell renders its own.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <span
      ref={ref}
      aria-hidden="true"
      style={{ opacity: opacity.to }}
      className={cn(CELL_DISC_CLASS, "bg-primary/15 rounded-full")}
    />
  );
}
