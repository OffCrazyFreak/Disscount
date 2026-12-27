import { detectPlatform } from "@/lib/pwa/install-platform";

type AppEvent =
  | "push-asked"
  | "push-turned-on"
  | "push-turned-off"
  | "push-opened"
  | "bell-opened"
  | "bell-shop-tapped"
  | "bell-list-made";

declare global {
  interface Window {
    umami?: { track: (payload: (page: object) => object) => void };
  }
}

/** Counted by kind of device only; Umami adds the page by itself, which would name the product. */
export function countEvent(event: AppEvent) {
  window.umami?.track((page) => ({
    ...page,
    name: event,
    data: { platform: detectPlatform() },
    url: "/",
    title: "",
    referrer: "",
  }));
}
