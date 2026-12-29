"use client";

import {
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type PointerEvent,
} from "react";

import { Link } from "@/i18n/navigation";
import { rememberLoadedAhead } from "@/lib/pages-loaded-ahead";

// A mouse on its way across a grid crosses many links, and each full page costs the server a render.
const HOVER_WAIT_MS = 50;

interface IIntentLinkProps extends Omit<
  ComponentProps<typeof Link>,
  "prefetch" | "href"
> {
  href: string;
}

/** Loads the whole next page once a finger, a resting mouse or focus lands on it, so a tap finds it ready. */
export default function IntentLink(props: IIntentLinkProps) {
  const [hasIntent, setHasIntent] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  function prefetchNow() {
    setHasIntent(true);
    rememberLoadedAhead(props.href);
  }

  function prefetchOnRest(event: PointerEvent) {
    if (event.pointerType !== "mouse") return prefetchNow();

    timer.current = window.setTimeout(prefetchNow, HOVER_WAIT_MS);
  }

  return (
    <Link
      {...props}
      prefetch={hasIntent}
      onPointerEnter={prefetchOnRest}
      onPointerLeave={() => window.clearTimeout(timer.current)}
      onTouchStart={prefetchNow}
      onFocus={prefetchNow}
    />
  );
}
