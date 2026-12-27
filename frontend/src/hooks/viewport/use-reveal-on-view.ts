"use client";

import { useEffect, useState, type RefObject } from "react";

/** What is on screen at load stays as the server drew it; only what is further down waits and plays. */
export function useRevealOnView(
  ref: RefObject<Element | null>,
  amount: number,
): "waiting" | "shown" | undefined {
  const [phase, setPhase] = useState<"waiting" | "shown">();

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (element.getBoundingClientRect().top < window.innerHeight) return;

    // eslint-disable-next-line react-hooks/set-state-in-effect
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
