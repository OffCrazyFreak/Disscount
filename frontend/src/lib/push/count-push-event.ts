import { detectPlatform } from "@/lib/pwa/install-platform";

type PushEvent = "asked" | "turned-on" | "turned-off" | "opened";

declare global {
  interface Window {
    umami?: { track: (payload: (page: object) => object) => void };
  }
}

/** Counted by kind of device only; Umami adds the page by itself, which would name the product. */
export function countPushEvent(event: PushEvent) {
  window.umami?.track((page) => ({
    ...page,
    name: `push-${event}`,
    data: { platform: detectPlatform() },
    url: "/",
    title: "",
    referrer: "",
  }));
}
