import { whenIdle } from "@/utils/browser/when-idle";

type BrowserSdk = typeof import("@/lib/sentry/browser-sdk");

let sdk: Promise<BrowserSdk> | null = null;

function loadOnceIdle(): Promise<BrowserSdk> {
  return new Promise<void>((resolve) => {
    whenIdle(resolve);
  })
    .then(() => import("@/lib/sentry/browser-sdk"))
    .catch((error: unknown) => {
      // Forgotten, so a report after the connection returns tries the download again.
      sdk = null;
      throw error;
    });
}

/** Reports wait until the page is drawn, because Sentry's 100 KB would otherwise hold up every page. */
export function withBrowserSentry(run: (sentry: BrowserSdk) => void) {
  if (typeof window === "undefined") return;

  sdk ??= loadOnceIdle();
  // A blocked or offline SDK must never break the page that reports to it.
  void sdk.then(run).catch(() => undefined);
}
