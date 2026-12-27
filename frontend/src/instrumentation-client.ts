// First import, because later ones define Zod schemas at module scope.
import "@/lib/zod-jitless";

import { moveResetTokenOutOfUrl } from "@/lib/auth/account/reset-token-storage";
import { withBrowserSentry } from "@/lib/sentry/browser/browser-sentry";
import { dropSharedTrace } from "@/lib/sentry/browser/drop-shared-trace";
import { moveUnsubscribeTokenOutOfUrl } from "@/lib/weekly-email/link-token-storage";

const isResetTokenInUrl = moveResetTokenOutOfUrl();
moveUnsubscribeTokenOutOfUrl();

// Now, because Sentry loads later, when an in-app move may have changed the address.
dropSharedTrace(window.location.pathname);

// Sentry's own handlers take over once it has loaded, so these cover only the time before.
function reportEarlyError(event: ErrorEvent) {
  withBrowserSentry((sentry) =>
    sentry.captureException(event.error ?? event.message),
  );
}

function reportEarlyRejection(event: PromiseRejectionEvent) {
  withBrowserSentry((sentry) => sentry.captureException(event.reason));
}

window.addEventListener("error", reportEarlyError);
window.addEventListener("unhandledrejection", reportEarlyRejection);

let isSentryRunning = false;

withBrowserSentry((sentry) => {
  window.removeEventListener("error", reportEarlyError);
  window.removeEventListener("unhandledrejection", reportEarlyRejection);
  isSentryRunning = true;
  if (!isResetTokenInUrl) sentry.startReplay();
});

export function onRouterTransitionStart(href: string, navigationType: string) {
  if (!isSentryRunning) return;
  withBrowserSentry((sentry) =>
    sentry.captureRouterTransitionStart(href, navigationType),
  );
}
