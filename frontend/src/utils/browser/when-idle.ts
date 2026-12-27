/** Runs once the page has nothing better to do; Safari has no idle callback, so it waits a moment. Returns a cancel. */
export function whenIdle(run: () => void): () => void {
  if (typeof requestIdleCallback === "function") {
    const id = requestIdleCallback(run, { timeout: 10_000 });
    return () => cancelIdleCallback(id);
  }

  const id = setTimeout(run, 3_000);
  return () => clearTimeout(id);
}

/** Leaving the app ends the wait at once, because a phone may never wake the page again. */
export function untilIdleOrHidden(): Promise<void> {
  if (document.visibilityState === "hidden") return Promise.resolve();

  return new Promise((resolve) => {
    function finish() {
      cancel();
      document.removeEventListener("visibilitychange", finish);
      resolve();
    }

    const cancel = whenIdle(finish);
    document.addEventListener("visibilitychange", finish);
  });
}
