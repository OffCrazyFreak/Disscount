export const SEND_TIMEOUT_MS = 20_000;

/** A write that never answers is aborted and counts as unsent; Safari before 16 has no timeout here. */
export function sendSignal(): AbortSignal | undefined {
  return typeof AbortSignal.timeout === "function"
    ? AbortSignal.timeout(SEND_TIMEOUT_MS)
    : undefined;
}
