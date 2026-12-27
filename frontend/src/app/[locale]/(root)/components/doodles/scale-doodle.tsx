"use client";

import DoodleCanvas, {
  drawIn,
} from "@/app/[locale]/(root)/components/doodles/doodle-canvas";

interface IScaleDoodleProps {
  className?: string;
}

export default function ScaleDoodle({ className }: IScaleDoodleProps) {
  return (
    <DoodleCanvas viewBox="0 0 24 24" strokeWidth={2} className={className}>
      <path d="M12 3v18" {...drawIn()} />
      <path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2" {...drawIn(0.2)} />
      <path
        d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"
        {...drawIn(0.4)}
      />
      <path
        d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"
        {...drawIn(0.5)}
      />
      <path d="M7 21h10" {...drawIn(0.7)} />
    </DoodleCanvas>
  );
}
