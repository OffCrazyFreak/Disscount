import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

interface IBelowTheFoldProps {
  children: ReactNode;
  /** Sets --skipped-height to the section's real height, so the page keeps its length while the section is skipped. */
  className: string;
}

/** Laying out the whole page first kept a slow phone from showing the top of it. */
export default function BelowTheFold({
  children,
  className,
}: IBelowTheFoldProps) {
  return (
    <div className="flow-root">
      {/* The room around the section is for shadows, which a skippable box cuts off at its edge. */}
      <div
        data-skippable
        className={cn(
          "-m-8 p-8 [content-visibility:auto] [contain-intrinsic-height:auto_var(--skipped-height)]",
          className,
        )}
      >
        {children}
      </div>
    </div>
  );
}
