"use client";

import { useEffect, useState, type RefObject } from "react";

/** Measuring inside a skipped section would lay all of it out, so its box is measured instead. */
function topOf(element: Element): number {
  const isSkipped =
    element.checkVisibility?.({ contentVisibilityAuto: true }) === false;
  const box = isSkipped ? element.closest("[data-skippable]") : null;

  return (box ?? element).getBoundingClientRect().top;
}

/** What is on screen at load stays as the server drew it; only what is further down waits and plays. */
export function useRevealOnView(
  ref: RefObject<Element | null>,
  amount: number,
): "waiting" | "shown" | undefined {
  const [phase, setPhase] = useState<"waiting" | "shown">();

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (topOf(element) < window.innerHeight) return;

    setPhase("waiting");

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setPhase("shown");
        observer.disconnect();
      },
      { threshold: amount },
    );
    observer.observe(element);

    return () => observer.disconnect();
  }, [ref, amount]);

  return phase;
}
