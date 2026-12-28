import type { CSSProperties, ReactNode } from "react";

interface IBelowTheFoldProps {
  children: ReactNode;
  /** The section's real height in pixels, so the page keeps its length while the section is skipped. */
  phoneHeight: number;
  wideHeight: number;
}

/** The browser lays the section out only once it is near the screen, so the first screen shows sooner. */
export default function BelowTheFold({
  children,
  phoneHeight,
  wideHeight,
}: IBelowTheFoldProps) {
  return (
    <div className="flow-root">
      {/* The room around the section is for shadows, which a skippable box cuts off at its edge. */}
      <div
        className="-m-8 p-8 [content-visibility:auto] [contain-intrinsic-height:auto_var(--phone-height)] md:[contain-intrinsic-height:auto_var(--wide-height)]"
        style={
          {
            "--phone-height": `${phoneHeight}px`,
            "--wide-height": `${wideHeight}px`,
          } as CSSProperties
        }
      >
        {children}
      </div>
    </div>
  );
}
