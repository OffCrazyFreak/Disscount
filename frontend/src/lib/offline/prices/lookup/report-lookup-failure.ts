import * as Sentry from "@sentry/nextjs";

let isReported = false;

function send(failure: string) {
  Sentry.captureException(
    new Error(`Offline price lookup failed: ${failure}`),
    {
      tags: { source: "offline-prices" },
    },
  );
}

// The lookup mostly fails without signal, when Sentry would drop the report, so it waits for the connection.
export default function reportLookupFailure(failure: string) {
  if (isReported) return;
  isReported = true;

  if (navigator.onLine) send(failure);
  else window.addEventListener("online", () => send(failure), { once: true });
}
