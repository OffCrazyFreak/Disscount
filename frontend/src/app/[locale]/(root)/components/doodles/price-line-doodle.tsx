"use client";

import DoodleCanvas, {
  drawIn,
  popIn,
} from "@/app/[locale]/(root)/components/doodles/doodle-canvas";

interface IPriceLineDoodleProps {
  className?: string;
}

export default function PriceLineDoodle({ className }: IPriceLineDoodleProps) {
  return (
    <DoodleCanvas viewBox="0 0 120 72" className={className}>
      <path
        d="M6 14 C 16 8, 22 26, 32 24 S 48 10, 56 20 S 74 44, 84 40 S 100 50, 108 56"
        strokeWidth="3"
        {...drawIn()}
      />
      <path d="M108 56 l-8-1.5 M108 56 l1-8" strokeWidth="3" {...drawIn(1.1)} />
      <g {...popIn(1.35)}>
        <circle cx="84" cy="40" r="3" fill="currentColor" stroke="none" />
        <path d="M84 34 v-9 h22 v13 h-9" fill="none" strokeWidth="2" />
        <path d="M89 30.5 h11" strokeWidth="2" />
      </g>
    </DoodleCanvas>
  );
}
