import { useState, useSyncExternalStore } from "react";

function subscribeToNothing() {
  return () => {};
}

/** A fact only the browser knows, read once; the server and hydration use the given answer, so they never differ. */
export function useOnceInBrowser<T>(read: () => T, onServer: T): T {
  const [readOnce] = useState(() => {
    let answer: { value: T } | undefined;

    return () => (answer ??= { value: read() }).value;
  });

  return useSyncExternalStore(subscribeToNothing, readOnce, () => onServer);
}
