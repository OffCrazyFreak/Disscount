"use client";

import { useState, type ComponentProps } from "react";

import { Link } from "@/i18n/navigation";

/** Prefetches once a pointer or focus lands on it, because a long list would fetch every page it shows. */
export default function IntentLink(props: ComponentProps<typeof Link>) {
  const [hasIntent, setHasIntent] = useState(false);

  function prefetchNow() {
    setHasIntent(true);
  }

  return (
    <Link
      {...props}
      prefetch={hasIntent ? null : false}
      onPointerEnter={prefetchNow}
      onTouchStart={prefetchNow}
      onFocus={prefetchNow}
    />
  );
}
