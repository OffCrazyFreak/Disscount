// iOS Safari exposes a non-standard `navigator.standalone` flag.
interface IOSNavigator extends Navigator {
  standalone?: boolean;
}

// Beyond standalone: the spec falls back to minimal-ui, and desktop may report window-controls-overlay.
const INSTALLED_DISPLAY_MODES = [
  "standalone",
  "minimal-ui",
  "fullscreen",
  "window-controls-overlay",
];

export function detectStandalone(): boolean {
  return (
    // Trusted Web Activities identify their Android app launch through the referrer.
    document.referrer.startsWith("android-app://") ||
    INSTALLED_DISPLAY_MODES.some(
      (mode) => window.matchMedia(`(display-mode: ${mode})`).matches,
    ) ||
    (window.navigator as IOSNavigator).standalone === true
  );
}

// Embedded browsers have no home screen or browser menu, so an install offer is a dead end.
export function detectInAppBrowser(): boolean {
  return /FBAN|FBAV|FB_IAB|Instagram|Line|Twitter|TikTok|Snapchat/i.test(
    window.navigator.userAgent,
  );
}

function detectIOS(): boolean {
  const ua = window.navigator.userAgent.toLowerCase();
  const isIPhoneLike = /iphone|ipad|ipod/.test(ua);
  // iPadOS reports as desktop Safari, so detect it via touch points.
  const isIPadOS =
    window.navigator.platform === "MacIntel" &&
    window.navigator.maxTouchPoints > 1;

  return isIPhoneLike || isIPadOS;
}

// Since iOS 16.4 any eligible browser can add to the home screen; webviews still cannot.
export function detectIOSInstallCapable(): boolean {
  return detectIOS() && !detectInAppBrowser();
}

// Desktop Safari installs through the menu bar; iPadOS shares its UA, so detectIOS rules it out first.
function detectMacSafari(): boolean {
  const ua = window.navigator.userAgent;

  return (
    !detectIOS() &&
    /Macintosh/.test(ua) &&
    /Safari/.test(ua) &&
    !/Chrome|Chromium|Edg|OPR/.test(ua)
  );
}

/** Four because these are different things to press, and naming the wrong one misleads. */
export type InstallPlatform = "ios" | "macSafari" | "android" | "desktop";

export function detectPlatform(): InstallPlatform {
  if (detectIOS()) return "ios";
  if (detectMacSafari()) return "macSafari";
  if (/Android/i.test(window.navigator.userAgent)) return "android";

  return "desktop";
}

// Firefox on the desktop has no install route at all; Firefox on Android installs fine, hence the split.
export function detectNoInstallRoute(): boolean {
  const ua = window.navigator.userAgent;
  const isFirefoxDesktop =
    /Firefox\//.test(ua) && !/Android|Mobile|Tablet/.test(ua);

  // A webview has no home screen to add to and no menu to reach.
  return isFirefoxDesktop || detectInAppBrowser();
}
