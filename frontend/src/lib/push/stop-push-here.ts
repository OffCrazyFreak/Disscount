import { forgetPushDevice } from "@/lib/api/push/queries";
import { unsubscribeBrowser } from "@/lib/push/browser-subscription";

// A sign-out must not wait on a weak signal; the server drops the device within minutes anyway.
const MAX_WAIT_MS = 2_000;

async function stop() {
  const wasSignedUp = await unsubscribeBrowser();
  if (wasSignedUp) await forgetPushDevice();
}

/** For signing out: nothing already on its way may show on a phone nobody is signed in on. */
export async function stopPushHere() {
  await Promise.race([
    stop().catch(() => undefined),
    new Promise((resolve) => setTimeout(resolve, MAX_WAIT_MS)),
  ]);
}
