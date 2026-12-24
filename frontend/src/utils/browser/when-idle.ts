/** Runs once the page has nothing better to do; Safari has no idle callback, so it waits a moment. Returns a cancel. */
export function whenIdle(run: () => void): () => void {
  if (typeof requestIdleCallback === "function") {
    const id = requestIdleCallback(run, { timeout: 10_000 });
    return () => cancelIdleCallback(id);
  }

  const id = setTimeout(run, 3_000);
  return () => clearTimeout(id);
}
