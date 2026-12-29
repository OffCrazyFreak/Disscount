import { useSyncExternalStore } from "react";

const listeners = new Set<() => void>();
let isWatching = false;

function notify() {
  listeners.forEach((listener) => listener());
}

// People also change it in the browser's own menus, where nothing but these tells us.
function watch() {
  if (isWatching) return;
  isWatching = true;

  document.addEventListener("visibilitychange", notify);
  navigator.permissions
    ?.query({ name: "notifications" })
    .then((status) => status.addEventListener("change", notify))
    .catch(() => undefined);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  watch();

  return () => {
    listeners.delete(listener);
  };
}

/** The browser's own answer for this device; null while rendering on the server and where it has no notifications. */
export function useNotificationPermission(): NotificationPermission | null {
  return useSyncExternalStore(
    subscribe,
    () => ("Notification" in window ? Notification.permission : null),
    () => null,
  );
}

/** Must be the first thing after a tap, because Safari refuses it once anything else was awaited. */
export async function askNotificationPermission(): Promise<NotificationPermission> {
  const answer = await Notification.requestPermission();
  notify();

  return answer;
}
