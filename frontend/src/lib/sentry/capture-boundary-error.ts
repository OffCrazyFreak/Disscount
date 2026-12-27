import { withBrowserSentry } from "@/lib/sentry/browser/browser-sentry";

function digestOf(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("digest" in error)) {
    return undefined;
  }

  return typeof error.digest === "string" ? error.digest : undefined;
}

/** The digest links a server error to its event; only componentDidCatch sees the component stack. */
export function captureBoundaryError(error: unknown, componentStack?: string) {
  const digest = digestOf(error);
  const hint = digest ? { tags: { digest } } : undefined;

  if (componentStack) {
    withBrowserSentry((sentry) =>
      sentry.captureReactException(error, { componentStack }, hint),
    );
  } else {
    withBrowserSentry((sentry) => sentry.captureException(error, hint));
  }
}
