"use client";

import IntentLink from "@/components/custom/common/links/intent-link";
import type { MouseEvent, ReactNode } from "react";

import { cn } from "@/lib/utils";

interface IStretchedLinkProps {
  href: string;
  /** Returning false cancels navigation, so a fired long press can suppress it. */
  onNavigate?: (viaKeyboard: boolean) => boolean | void;
  className?: string;
  children: ReactNode;
}

/** Selectable children need `relative z-10`, controls `z-20`; the root needs `relative isolate`. */
export default function StretchedLink({
  href,
  onNavigate,
  className,
  children,
}: IStretchedLinkProps) {
  function handleNavigate(event: MouseEvent<HTMLAnchorElement>) {
    // Those open a new tab or window, or download, and this page stays.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;

    if (onNavigate?.(event.detail === 0) === false) {
      event.preventDefault();
    }
  }

  return (
    <IntentLink
      href={href}
      onClick={handleNavigate}
      className={cn(
        "after:absolute after:inset-0 after:rounded-[inherit] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        className,
      )}
    >
      {children}
    </IntentLink>
  );
}
