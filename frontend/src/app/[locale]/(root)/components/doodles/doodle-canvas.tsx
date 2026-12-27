"use client";

import { useRef, type CSSProperties, type ReactNode } from "react";

import { useRevealOnView } from "@/hooks/viewport/use-reveal-on-view";
import { cn } from "@/lib/utils";

export function drawIn(delay = 0) {
  return {
    className: "doodle-draw",
    pathLength: 1,
    style: { "--reveal-delay": `${delay}s` } as CSSProperties,
  };
}

export function popIn(delay = 0) {
  return {
    className: "doodle-pop",
    style: { "--reveal-delay": `${delay}s` } as CSSProperties,
  };
}

interface IDoodleCanvasProps {
  viewBox: string;
  className?: string;
  strokeWidth?: number;
  children: ReactNode;
}

export default function DoodleCanvas({
  viewBox,
  className,
  strokeWidth = 2.5,
  children,
}: IDoodleCanvasProps) {
  const ref = useRef<SVGSVGElement>(null);
  const phase = useRevealOnView(ref, 0.6);

  return (
    <svg
      ref={ref}
      xmlns="http://www.w3.org/2000/svg"
      viewBox={viewBox}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn("pointer-events-none", className)}
      data-reveal={phase}
    >
      {children}
    </svg>
  );
}
