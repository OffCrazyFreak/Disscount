import {
  detectInAppBrowser,
  detectIOSInstallCapable,
  detectStandalone,
} from "@/lib/pwa/install-platform";

export type PushSupport = "ready" | "needsHomeScreen" | "unsupported";

/** Whether this browser can get a push at all, before any permission is asked. */
export function pushSupport(): PushSupport {
  if (detectInAppBrowser()) return "unsupported";

  // An iPhone allows push only for an app on its home screen, and its browser tabs lack PushManager.
  if (detectIOSInstallCapable() && !detectStandalone()) {
    return "needsHomeScreen";
  }

  const isReady =
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window;

  return isReady ? "ready" : "unsupported";
}
