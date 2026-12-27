"use client";

import { useEffect, useState } from "react";

import { whenIdle } from "@/utils/browser/when-idle";

/** Turns true once, when the page has finished its first work. */
export default function useIsIdleReached(): boolean {
  const [isReached, setIsReached] = useState(false);
  useEffect(() => whenIdle(() => setIsReached(true)), []);

  return isReached;
}
