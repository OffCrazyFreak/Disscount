import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NOTIFICATION_QUERY_KEYS } from "@/lib/api/notifications/keys";
import { useOpenBellAfterLostTap } from "@/lib/push/use-open-bell-after-lost-tap";

const { state } = vi.hoisted(() => ({
  state: {
    tags: [] as string[],
    lastSentOn: null as string | null,
    isIPhone: true,
  },
}));

vi.mock("@/lib/push/browser-subscription", () => ({
  shownMessageTags: async () => state.tags,
}));
vi.mock("@/lib/api/push/queries", () => ({
  getPush: async () => ({ lastSentOn: state.lastSentOn }),
}));
vi.mock("@/lib/pwa/install-platform", () => ({
  detectIOSInstallCapable: () => state.isIPhone,
  detectStandalone: () => true,
}));

const open = vi.fn();

function mount({ hasNews = true } = {}) {
  const queryClient = new QueryClient();
  const bellData = { priceDrops: [{ isNew: hasNews }], expiringCards: [] };
  queryClient.setQueryDefaults(NOTIFICATION_QUERY_KEYS.bell, {
    queryFn: () => bellData,
  });
  queryClient.setQueryData(NOTIFICATION_QUERY_KEYS.bell, bellData);

  function Bell({ isOpen }: { isOpen: boolean }) {
    useOpenBellAfterLostTap({ isEnabled: true, isOpen, open });

    return null;
  }

  function bell(isOpen: boolean) {
    return (
      <QueryClientProvider client={queryClient}>
        <Bell isOpen={isOpen} />
      </QueryClientProvider>
    );
  }

  const { rerender } = render(bell(false));

  return { setOpen: (isOpen: boolean) => rerender(bell(isOpen)) };
}

async function comeBack() {
  await act(async () => {
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(2_000);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  open.mockClear();
  state.tags = [];
  state.lastSentOn = "2026-12-24";
  state.isIPhone = true;
});

afterEach(() => vi.useRealTimers());

describe("useOpenBellAfterLostTap", () => {
  it("opens the bell when the day's message is gone from the phone", async () => {
    mount();
    await comeBack();

    expect(open).toHaveBeenCalledOnce();
  });

  it("leaves the person alone while the message still waits", async () => {
    state.tags = ["2026-12-24"];
    mount();
    await comeBack();

    expect(open).not.toHaveBeenCalled();
  });

  it.each([
    ["no message ever went out", () => void (state.lastSentOn = null), true],
    ["it is no iPhone", () => void (state.isIPhone = false), true],
    ["the bell has nothing new", () => undefined, false],
  ])("stays closed when %s", async (_, arrange, hasNews) => {
    arrange();
    mount({ hasNews });
    await comeBack();

    expect(open).not.toHaveBeenCalled();
  });

  it("opens once per message, however the bell was opened", async () => {
    const { setOpen } = mount();
    await act(async () => {
      setOpen(true);
      await vi.advanceTimersByTimeAsync(100);
    });
    setOpen(false);
    await comeBack();
    expect(open).not.toHaveBeenCalled();

    state.lastSentOn = "2026-12-25";
    await comeBack();
    expect(open).toHaveBeenCalledOnce();
  });
});
