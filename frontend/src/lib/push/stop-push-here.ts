import { backendProxyHeaders } from "@/lib/backend-proxy/contract/client-headers";
import { forgetPushDevice } from "@/lib/api/push/queries";
import {
  isBrowserSubscribed,
  unsubscribeBrowser,
} from "@/lib/push/browser-subscription";

// A sign-out must not wait on a weak signal; the server drops the device within minutes anyway.
const MAX_WAIT_MS = 2_000;

async function stop() {
  // Asked for together, so the server hears it while the session that is leaving still holds.
  const headers = backendProxyHeaders();
  const forgetting = (await isBrowserSubscribed()) && forgetPushDevice(headers);

  await Promise.allSettled([unsubscribeBrowser(), forgetting]);
}

/** For signing out: nothing already on its way may show on a phone nobody is signed in on. */
export async function stopPushHere() {
  await Promise.race([
    stop().catch(() => undefined),
    new Promise((resolve) => setTimeout(resolve, MAX_WAIT_MS)),
  ]);
}
