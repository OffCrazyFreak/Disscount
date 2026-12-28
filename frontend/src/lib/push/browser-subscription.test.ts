import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  markBrowserSaved,
  subscribeBrowser,
  unsubscribeBrowser,
} from "@/lib/push/browser-subscription";

const KEY = "BPub-lic_Key";

function bytesOf(key: string) {
  const binary = atob(key.replaceAll("-", "+").replaceAll("_", "/"));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0)).buffer;
}

function subscriptionWith(key: string, endpoint: string) {
  return {
    options: { applicationServerKey: bytesOf(key) },
    endpoint,
    unsubscribe: vi.fn(async () => true),
    toJSON: () => ({ endpoint, keys: { p256dh: "p", auth: "a" } }),
  };
}

let existing: ReturnType<typeof subscriptionWith> | null;
const subscribe = vi.fn(async () => subscriptionWith(KEY, "https://new"));

/** A worker that knows push answers through the port it is handed. */
function registrationWith({ knowsPush }: { knowsPush: boolean }) {
  return {
    active: {
      postMessage: (message: unknown, [port]: MessagePort[]) => {
        if (knowsPush) port.postMessage(message);
      },
    },
    pushManager: { getSubscription: async () => existing, subscribe },
  };
}

function useRegistration(registration: object | undefined) {
  vi.stubGlobal("navigator", {
    serviceWorker: { getRegistration: async () => registration },
  });
}

beforeEach(() => {
  markBrowserSaved();
  existing = null;
  subscribe.mockClear();
  useRegistration(registrationWith({ knowsPush: true }));
});

afterEach(() => vi.unstubAllGlobals());

describe("subscribeBrowser", () => {
  it("signs a new browser up and hands over its address", async () => {
    expect(await subscribeBrowser(KEY, { isKnown: true })).toEqual({
      endpoint: "https://new",
      p256dh: "p",
      auth: "a",
    });
    expect(subscribe).toHaveBeenCalledWith({
      userVisibleOnly: true,
      applicationServerKey: KEY,
    });
  });

  it("keeps the sign-up a browser has, and replaces one made with another key", async () => {
    existing = subscriptionWith(KEY, "https://old");
    expect((await subscribeBrowser(KEY, { isKnown: true })).endpoint).toBe(
      "https://old",
    );

    const outdated = subscriptionWith("AAAA", "https://old");
    existing = outdated;
    expect((await subscribeBrowser(KEY, { isKnown: true })).endpoint).toBe(
      "https://new",
    );
    expect(outdated.unsubscribe).toHaveBeenCalledOnce();
  });

  it("starts over when the server does not know the browser, because its address may be given up", async () => {
    const givenUp = subscriptionWith(KEY, "https://old");
    existing = givenUp;

    const address = await subscribeBrowser(KEY, { isKnown: false });

    expect(address.endpoint).toBe("https://new");
    expect(givenUp.unsubscribe).toHaveBeenCalledOnce();
  });

  it("takes away messages left by whoever had a sign-up this account does not know", async () => {
    existing = subscriptionWith(KEY, "https://old");
    const message = { close: vi.fn() };
    useRegistration({
      ...registrationWith({ knowsPush: true }),
      getNotifications: async () => [message],
    });

    await subscribeBrowser(KEY, { isKnown: false });

    expect(message.close).toHaveBeenCalledOnce();
  });

  it("keeps an address while only our own save of it failed, and lets it go once that was saved", async () => {
    const working = subscriptionWith(KEY, "https://old");
    existing = working;
    await subscribeBrowser(KEY, { isKnown: true });

    await subscribeBrowser(KEY, { isKnown: false });
    expect(working.unsubscribe).not.toHaveBeenCalled();

    markBrowserSaved();
    await subscribeBrowser(KEY, { isKnown: false });
    expect(working.unsubscribe).toHaveBeenCalledOnce();
  });

  it("keeps a known address also when the service worker was too slow to answer", async () => {
    const working = subscriptionWith(KEY, "https://old");
    existing = working;
    useRegistration(registrationWith({ knowsPush: false }));
    await expect(subscribeBrowser(KEY, { isKnown: true })).rejects.toThrow();

    useRegistration(registrationWith({ knowsPush: true }));
    await subscribeBrowser(KEY, { isKnown: false });

    expect(working.unsubscribe).not.toHaveBeenCalled();
  });

  it("does not keep a given up address after the sign-up itself failed", async () => {
    const givenUp = subscriptionWith(KEY, "https://old");
    existing = givenUp;
    useRegistration(registrationWith({ knowsPush: false }));
    await expect(subscribeBrowser(KEY, { isKnown: false })).rejects.toThrow();

    useRegistration(registrationWith({ knowsPush: true }));
    const address = await subscribeBrowser(KEY, { isKnown: false });

    expect(address.endpoint).toBe("https://new");
  });

  it("refuses while an old service worker still runs, which could not show a push", async () => {
    useRegistration(registrationWith({ knowsPush: false }));

    await expect(subscribeBrowser(KEY, { isKnown: true })).rejects.toThrow();
    expect(subscribe).not.toHaveBeenCalled();
  });
});

describe("unsubscribeBrowser", () => {
  it("ends the sign-up and takes away messages nobody read yet", async () => {
    const subscription = subscriptionWith(KEY, "https://old");
    existing = subscription;
    const message = { close: vi.fn() };
    useRegistration({
      ...registrationWith({ knowsPush: true }),
      getNotifications: async () => [message],
    });

    await unsubscribeBrowser();

    expect(subscription.unsubscribe).toHaveBeenCalledOnce();
    expect(message.close).toHaveBeenCalledOnce();
  });

  it("takes the messages away also when the sign-up cannot be ended", async () => {
    const subscription = subscriptionWith(KEY, "https://old");
    subscription.unsubscribe.mockRejectedValueOnce(new Error("no"));
    existing = subscription;
    const message = { close: vi.fn() };
    useRegistration({
      ...registrationWith({ knowsPush: true }),
      getNotifications: async () => [message],
    });

    await expect(unsubscribeBrowser()).rejects.toThrow("no");
    expect(message.close).toHaveBeenCalledOnce();
  });

  it("lets a new sign-up wait until the old one has ended", async () => {
    const subscription = subscriptionWith(KEY, "https://old");
    const steps: string[] = [];
    const { promise: browserIsDone, resolve: finish } =
      Promise.withResolvers<void>();
    subscription.unsubscribe.mockImplementationOnce(async () => {
      await browserIsDone;
      existing = null;
      steps.push("ended");
      return true;
    });
    existing = subscription;
    useRegistration(registrationWith({ knowsPush: true }));

    void unsubscribeBrowser();
    const signingUp = subscribeBrowser(KEY, { isKnown: true }).then(() =>
      steps.push("signed up"),
    );
    finish();
    await signingUp;

    expect(steps).toEqual(["ended", "signed up"]);
    expect(subscribe).toHaveBeenCalledOnce();
  });

  it("does nothing where no service worker is registered", async () => {
    useRegistration(undefined);

    await expect(unsubscribeBrowser()).resolves.toBeUndefined();
  });
});
