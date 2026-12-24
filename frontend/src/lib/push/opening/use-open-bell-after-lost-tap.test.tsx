import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NOTIFICATION_QUERY_KEYS } from "@/lib/api/notifications/keys";
import { useOpenBellAfterLostTap } from "@/lib/push/opening/use-open-bell-after-lost-tap";
import { getLastPushOpenedOn } from "@/utils/browser/local-storage";

const { state } = vi.hoisted(() => ({
  state: {
    tags: [] as string[],
    lastSentOn: null as string | null,
    isIPhone: true,
    isOn: true,
    pathname: "/",
  },
}));

vi.mock("@/lib/push/browser-subscription", () => ({
  shownMessageTags: async () => state.tags,
}));
vi.mock("@/lib/api/push/queries", () => ({
  getPush: async () => ({ isOn: state.isOn, lastSentOn: state.lastSentOn }),
}));
vi.mock("@/lib/pwa/install-platform", () => ({
  detectIOSInstallCapable: () => state.isIPhone,
  detectStandalone: () => true,
}));

vi.mock("@/i18n/navigation", () => ({
  usePathname: () => state.pathname,
  useRouter: () => ({ push }),
}));

const open = vi.fn();
const push = vi.fn();

function mount({ hasNews = true } = {}) {
  const queryClient = new QueryClient();
  const bellData = { priceDrops: [{ isNew: hasNews }], expiringCards: [] };
  queryClient.setQueryDefaults(NOTIFICATION_QUERY_KEYS.bell, {
    queryFn: () => bellData,
  });
  queryClient.setQueryData(NOTIFICATION_QUERY_KEYS.bell, bellData);

  const { unmount } = renderHook(
    () => useOpenBellAfterLostTap({ isEnabled: true, open }),
    {
      wrapper: ({ children }) => (
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      ),
    },
  );

  return {
    unmount,
    setNews: (isNew: boolean) => (bellData.priceDrops = [{ isNew }]),
  };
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
  push.mockClear();
  state.tags = [];
  state.lastSentOn = "2026-12-24";
  state.isIPhone = true;
  state.isOn = true;
  state.pathname = "/";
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
    ["push is off", () => void (state.isOn = false), true],
    ["it is no iPhone", () => void (state.isIPhone = false), true],
    ["the bell has nothing new", () => undefined, false],
  ])("stays closed when %s", async (_, arrange, hasNews) => {
    arrange();
    mount({ hasNews });
    await comeBack();

    expect(open).not.toHaveBeenCalled();
  });

  it("stays closed for later news that no message told of", async () => {
    const { setNews } = mount({ hasNews: false });
    await comeBack();

    setNews(true);
    await comeBack();

    expect(open).not.toHaveBeenCalled();
  });

  it("leaves the map first, whose phone view hides the bell", async () => {
    state.pathname = "/map";
    mount();
    await comeBack();

    expect(push).toHaveBeenCalledWith("/");
    expect(open).toHaveBeenCalledOnce();
  });

  it("opens once per message", async () => {
    mount();
    await comeBack();
    await comeBack();
    expect(open).toHaveBeenCalledOnce();

    state.lastSentOn = "2026-12-25";
    await comeBack();
    expect(open).toHaveBeenCalledTimes(2);
  });

  it("asks again later when the connection went before the news came", async () => {
    mount();
    onlineManager.setOnline(false);
    await comeBack();
    expect(open).not.toHaveBeenCalled();

    onlineManager.setOnline(true);
    await comeBack();
    expect(open).toHaveBeenCalledOnce();
  });

  it("forgets the check when the bell goes, as on signing out", async () => {
    const { unmount } = mount();
    document.dispatchEvent(new Event("visibilitychange"));
    unmount();
    await vi.advanceTimersByTimeAsync(2_000);

    expect(open).not.toHaveBeenCalled();
    expect(getLastPushOpenedOn()).toBeUndefined();
  });
});
