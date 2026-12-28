import {
  isWorkerMessage,
  PUSH_OPENED_MESSAGE,
} from "@/lib/push/worker-messages";

const listeners = new Set<() => void>();
// A tap can arrive while the page still loads and no bell is there to open.
let isWaiting = false;

function deliver() {
  if (!isWaiting || listeners.size === 0) return;

  isWaiting = false;
  listeners.forEach((listener) => listener());
}

function handleMessage({ data }: MessageEvent) {
  if (!isWorkerMessage(data, PUSH_OPENED_MESSAGE)) return;

  isWaiting = true;
  deliver();
}

/** Started once for the whole app, before anybody is known to be signed in. */
export function watchPushTaps() {
  navigator.serviceWorker?.addEventListener("message", handleMessage);

  return () =>
    navigator.serviceWorker?.removeEventListener("message", handleMessage);
}

export function onPushTap(listener: () => void) {
  listeners.add(listener);
  deliver();

  return () => {
    listeners.delete(listener);
  };
}
