import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

interface IAnimatedIconProps {
  size?: number;
  className?: string;
  /** Plays on the whole icon while a pointer is over it */
  hoverClassName?: string;
  children: ReactNode;
}

/** Plays on hover in CSS, because the footer and header are on every page and must not load an animation library. */
export default function AnimatedIcon({
  size = 28,
  className,
  hoverClassName,
  children,
}: IAnimatedIconProps) {
  return (
    <div
      className={cn(
        "group/icon inline-flex items-center justify-center",
        className,
      )}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={hoverClassName}
        aria-hidden="true"
      >
        {children}
      </svg>
    </div>
  );
}
