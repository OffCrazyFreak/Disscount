import { whenIdle } from "@/utils/browser/when-idle";

type BrowserSdk = typeof import("@/lib/sentry/browser/browser-sdk");
type SentryTask = (sentry: BrowserSdk) => void;

// An ad blocker keeps the SDK away for good, so the reports waiting for it need an end.
const MAX_WAITING = 50;

let sdk: BrowserSdk | null = null;
let isLoading = false;
let waiting: SentryTask[] = [];

async function load() {
  try {
    const loaded = await import("@/lib/sentry/browser/browser-sdk");
    const tasks = waiting;
    waiting = [];
    sdk = loaded;
    tasks.forEach((run) => run(loaded));
  } catch {
    // Blocked or offline: the tasks keep waiting, and the next report tries again.
  } finally {
    isLoading = false;
  }
}

/** Reports wait until the page is drawn, because Sentry's 100 KB would otherwise hold up every page. */
export function withBrowserSentry(run: SentryTask) {
  if (typeof window === "undefined") return;

  if (sdk) {
    run(sdk);
    return;
  }

  if (waiting.length < MAX_WAITING) waiting.push(run);
  if (isLoading) return;

  isLoading = true;
  whenIdle(() => void load());
}
