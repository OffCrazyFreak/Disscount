import { detectPlatform } from "@/lib/pwa/install-platform";

type PushEvent = "asked" | "turned-on" | "turned-off" | "opened";

declare global {
  interface Window {
    umami?: { track: (name: string, data?: Record<string, string>) => void };
  }
}

/** Counted by kind of device only, never with a person or a product. */
export function countPushEvent(event: PushEvent) {
  window.umami?.track(`push-${event}`, { platform: detectPlatform() });
}
