import { waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import PushSync from "@/components/custom/push/push-sync";
import { renderWithProviders } from "@/test/render";

const { state, subscribeBrowser, unsubscribeBrowser, savePushDevice } =
  vi.hoisted(() => ({
    state: {
      isSignedIn: true,
      hasProfile: true,
      sessionError: null as object | null,
      isOn: true as boolean | null,
      isDeviceSaved: true,
      permission: "granted",
    },
    subscribeBrowser: vi.fn(async () => ({
      endpoint: "e",
      p256dh: "p",
      auth: "a",
    })),
    unsubscribeBrowser: vi.fn(async () => true),
    savePushDevice: vi.fn(async () => undefined),
  }));

vi.mock("@/lib/push/browser-subscription", () => ({
  markBrowserSaved: vi.fn(),
  subscribeBrowser,
  unsubscribeBrowser,
}));
vi.mock("@/lib/push/use-notification-permission", () => ({
  useNotificationPermission: () => state.permission,
}));
vi.mock("@/lib/api/push/queries", () => ({ savePushDevice }));
vi.mock("@/lib/api/push/hooks", () => ({
  usePushQuery: () => ({
    data: state.hasProfile
      ? {
          publicKey: "key",
          isOn: state.isOn,
          isDeviceSaved: state.isDeviceSaved,
        }
      : undefined,
  }),
}));
vi.mock("@/lib/auth/client", () => ({
  useSession: () => ({
    data: state.isSignedIn ? { session: { id: "s1" } } : null,
    isPending: false,
    error: state.sessionError,
  }),
}));
vi.mock("@/context/user-context", () => ({
  useUser: () => ({ isAuthenticated: state.hasProfile }),
}));

beforeEach(() => {
  vi.clearAllMocks();
  state.isSignedIn = true;
  state.hasProfile = true;
  state.sessionError = null;
  state.isOn = true;
  state.isDeviceSaved = true;
  state.permission = "granted";
});

describe("PushSync", () => {
  it("reports an allowed browser again, as no new choice", async () => {
    renderWithProviders(<PushSync />);

    await waitFor(() =>
      expect(savePushDevice).toHaveBeenCalledExactlyOnceWith({
        endpoint: "e",
        p256dh: "p",
        auth: "a",
        locale: "hr",
      }),
    );
    expect(unsubscribeBrowser).not.toHaveBeenCalled();
  });

  it.each([true, false])(
    "says whether the server still knows this browser (%s)",
    async (isKnown) => {
      state.isDeviceSaved = isKnown;
      renderWithProviders(<PushSync />);

      await waitFor(() =>
        expect(subscribeBrowser).toHaveBeenCalledExactlyOnceWith("key", {
          isKnown,
        }),
      );
    },
  );

  it.each([null, false])(
    "never signs up for an account that did not turn push on (%s), and ends what an earlier person left",
    async (isOn) => {
      state.isOn = isOn;
      renderWithProviders(<PushSync />);

      await waitFor(() => expect(unsubscribeBrowser).toHaveBeenCalledOnce());
      expect(subscribeBrowser).not.toHaveBeenCalled();
    },
  );

  it("ends push once nobody is signed in, but not when that is only unknown", async () => {
    state.hasProfile = false;
    renderWithProviders(<PushSync />);
    expect(unsubscribeBrowser).not.toHaveBeenCalled();

    state.isSignedIn = false;
    state.sessionError = {};
    renderWithProviders(<PushSync />);
    expect(unsubscribeBrowser).not.toHaveBeenCalled();

    state.sessionError = null;
    renderWithProviders(<PushSync />);
    await waitFor(() => expect(unsubscribeBrowser).toHaveBeenCalledOnce());
  });
});
