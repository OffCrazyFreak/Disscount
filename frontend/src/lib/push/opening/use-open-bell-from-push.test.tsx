import { act } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useOpenBellFromPush } from "@/lib/push/opening/use-open-bell-from-push";
import { watchPushTaps } from "@/lib/push/opening/push-taps";
import { PUSH_OPENED_MESSAGE } from "@/lib/push/worker-messages";
import { renderHookWithProviders } from "@/test/render";

const push = vi.fn();
let pathname = "/";

vi.mock("@/i18n/navigation", () => ({
  usePathname: () => pathname,
  useRouter: () => ({ push }),
}));

afterEach(() => {
  pathname = "/";
  window.history.replaceState(null, "", "/");
  vi.unstubAllGlobals();
});

describe("useOpenBellFromPush", () => {
  it("opens the bell once for an address a push opened, and cleans the address", () => {
    window.history.replaceState(null, "", "/en?bell=push&q=milk");
    const open = vi.fn();

    renderHookWithProviders(() => useOpenBellFromPush(true, open));
    renderHookWithProviders(() => useOpenBellFromPush(true, open));

    expect(open).toHaveBeenCalledOnce();
    expect(window.location.search).toBe("?q=milk");
  });

  it("leaves the address alone for a bell that must not open by itself", () => {
    window.history.replaceState(null, "", "/?bell=push");
    const open = vi.fn();

    renderHookWithProviders(() => useOpenBellFromPush(false, open));

    expect(open).not.toHaveBeenCalled();
    expect(window.location.search).toBe("?bell=push");
  });

  it("keeps a tap that came before the bell was there", () => {
    const serviceWorker = new EventTarget();
    vi.stubGlobal("navigator", { serviceWorker, userAgent: "" });
    const open = vi.fn();
    const stop = watchPushTaps();

    act(() => {
      serviceWorker.dispatchEvent(
        new MessageEvent("message", { data: { type: "something-else" } }),
      );
      serviceWorker.dispatchEvent(
        new MessageEvent("message", { data: PUSH_OPENED_MESSAGE }),
      );
    });
    renderHookWithProviders(() => useOpenBellFromPush(true, open));
    stop();

    expect(open).toHaveBeenCalledOnce();
  });

  it("leaves the map first, whose phone view hides the bell", () => {
    window.history.replaceState(null, "", "/map?bell=push");
    pathname = "/map";
    const open = vi.fn();

    renderHookWithProviders(() => useOpenBellFromPush(true, open));

    expect(push).toHaveBeenCalledWith("/");
    expect(open).toHaveBeenCalledOnce();
  });
});
