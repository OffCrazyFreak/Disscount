"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useReducedMotionSafe } from "@/hooks/viewport/use-reduced-motion-safe";
import { cn } from "@/lib/utils";
import { tagLineIds } from "@/app/[locale]/(root)/data/landing";

const ROTATE_INTERVAL_MS = 4000;

// SSR always renders the first tagline, so the HTML stays deterministic.
export default function HeroTagline() {
  const t = useTranslations("landing");
  const [{ index, previousIndex }, setShown] = useState<{
    index: number;
    previousIndex: number | null;
  }>({ index: 0, previousIndex: null });
  const reduced = useReducedMotionSafe();

  useEffect(() => {
    // Picked after mount, because Math.random() during render would not match the server's tagLines[0].
    if (reduced) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setShown({
        index: Math.floor(Math.random() * tagLineIds.length),
        previousIndex: null,
      });
      return;
    }

    const id = setInterval(() => {
      setShown((shown) => ({
        index: (shown.index + 1) % tagLineIds.length,
        previousIndex: shown.index,
      }));
    }, ROTATE_INTERVAL_MS);

    return () => clearInterval(id);
  }, [reduced]);

  const tagline = t(`taglines.${tagLineIds[index]}`);

  if (reduced) {
    return (
      <span className="relative block h-7 sm:h-8 leading-tight overflow-hidden">
        <span className="block">{tagline}</span>
      </span>
    );
  }

  return (
    <span className="relative block h-7 sm:h-8 leading-tight overflow-hidden">
      {previousIndex !== null && (
        <span
          key={`out-${previousIndex}`}
          aria-hidden="true"
          className="absolute inset-x-0 block animate-[tagline-out_300ms_ease-out_forwards]"
        >
          {t(`taglines.${tagLineIds[previousIndex]}`)}
        </span>
      )}
      <span
        key={index}
        className={cn(
          "block",
          previousIndex !== null &&
            "animate-stagger-in [--stagger-distance:24px]",
        )}
      >
        {tagline}
      </span>
    </span>
  );
}
