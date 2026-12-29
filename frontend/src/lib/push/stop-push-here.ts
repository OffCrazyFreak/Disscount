import { TARGET_SESSION } from "@/lib/auth/account/session-target";
import { getLastSession } from "@/utils/browser/storage/auth";
import { backendProxyHeaders } from "@/lib/backend-proxy/contract/client-headers";
import { forgetPushDevice } from "@/lib/api/push/queries";
import {
  isBrowserSubscribed,
  unsubscribeBrowser,
} from "@/lib/push/browser-subscription";

// A sign-out must not wait on a weak signal; the server drops the device within minutes anyway.
const MAX_WAIT_MS = 2_000;

async function stop(sessionId: string | null) {
  // Asked for together, so the server hears it while the session that is leaving still holds.
  const headers = backendProxyHeaders();
  if (sessionId) headers[TARGET_SESSION] = sessionId;
  const subscribed = await isBrowserSubscribed();
  const current = getLastSession();
  if (current && current.sessionId !== sessionId) return;
  const forgetting = subscribed && sessionId && forgetPushDevice(headers);

  await Promise.allSettled([unsubscribeBrowser(), forgetting]);
}

/** For signing out: nothing already on its way may show on a phone nobody is signed in on. */
export async function stopPushHere(sessionId: string | null = null) {
  await Promise.race([
    stop(sessionId).catch(() => undefined),
    new Promise((resolve) => setTimeout(resolve, MAX_WAIT_MS)),
  ]);
}
