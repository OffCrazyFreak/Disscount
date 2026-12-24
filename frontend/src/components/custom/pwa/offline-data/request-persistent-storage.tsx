"use client";

import { useEffect } from "react";

// Firefox shows a popup, so there requestPersistentStorage asks once, when there is something to keep.
function asksWithPopup(): boolean {
  return navigator.userAgent.includes("Firefox/");
}

// Best-effort, on every visit: other browsers decide silently and may agree later, for example once installed.
export default function RequestPersistentStorage() {
  useEffect(() => {
    if (!navigator.storage?.persist || !navigator.storage.persisted) return;
    if (asksWithPopup()) return;

    navigator.storage
      .persisted()
      .then((isPersisted) => {
        if (!isPersisted) return navigator.storage.persist();
      })
      .catch(() => {
        // Persistence is an optimization, not a requirement - ignore failures.
      });
  }, []);

  return null;
}
