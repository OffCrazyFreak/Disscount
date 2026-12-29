import { webcrypto } from "node:crypto";
import { act, waitFor } from "@testing-library/react";
import {
  QueryClient,
  dehydrate,
  onlineManager,
  useQueryClient,
} from "@tanstack/react-query";
import * as Sentry from "@sentry/nextjs";
import { http, HttpResponse } from "msw/http";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import ReactQueryProviderWrapper from "@/app/providers/react-query-provider";
import { setCacheIdentity } from "@/lib/offline/cache/cache-identity";
import { persistOptions } from "@/lib/offline/cache/persister";
import {
  getQueuedChanges,
  resetQueueStateForTests,
} from "@/lib/offline/queue/queue-state";
import { renderWithProviders } from "@/test/render";
import { server } from "@/test/msw-server";

const disk = vi.hoisted(() => new Map<string, unknown>());
vi.mock("@/utils/browser/when-idle", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/utils/browser/when-idle")>()),
  untilIdleOrHidden: () => new Promise<void>(() => undefined),
}));
const otherStores = vi.hoisted(() => new Map<string, unknown>());
vi.mock("idb-keyval", () => {
  // The queue and the guest lists keep their own databases, which must not see the snapshot.
  const storeOf = (store?: string) => (store ? otherStores : disk);

  return {
    get: async (key: string, store?: string) => storeOf(store).get(key),
    set: async (key: string, value: unknown, store?: string) =>
      void storeOf(store).set(key, value),
    del: async (key: string, store?: string) => void storeOf(store).delete(key),
    keys: async (store?: string) => [...storeOf(store).keys()],
    entries: async (store?: string) => [...storeOf(store).entries()],
    createStore: (name: string) => name,
    delMany: async (keys: string[], store?: string) =>
      keys.forEach((key) => storeOf(store).delete(key)),
  };
});

vi.mock("@/lib/offline/card-photos/idb-transactions", () => ({
  replaceIf: async (
    key: string,
    _store: unknown,
    matches: (value: unknown) => boolean,
    value: unknown,
  ) => {
    if (matches(otherStores.get(key))) otherStores.set(key, value);
  },
  updateIfPresent: async (
    key: string,
    _store: unknown,
    update: (value: unknown) => unknown,
  ) => {
    if (otherStores.has(key))
      otherStores.set(key, update(otherStores.get(key)));
  },
}));

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }));
vi.mock("@/lib/sentry/browser/browser-sentry");

const CARD_ID = "0f3a9d52-6c1e-4b7a-8e2d-9a4c5b6d7e81";
const SNAPSHOT_KEY = "pingai-react-query-cache:user-a";

async function saveQueuedPin() {
  onlineManager.setOnline(false);

  const before = new QueryClient();

  // Saved the way versions before the card queue saved a card write.
  const pin = before.getMutationCache().build(before, {
    mutationKey: ["digitalCards", "pin"],
    networkMode: "online",
    mutationFn: () => Promise.resolve(),
  });
  void pin.execute({ id: CARD_ID, pinned: true });
  await waitFor(() => expect(pin.state.isPaused).toBe(true));

  disk.set(
    SNAPSHOT_KEY,
    JSON.stringify({
      timestamp: Date.now(),
      buster: persistOptions.buster,
      priceShape: "positive-numbers",
      clientState: dehydrate(before, persistOptions.dehydrateOptions),
    }),
  );

  // The page that queued it is gone; the next start only sees the disk.
  onlineManager.setOnline(true);
}

function savedMutations(): number {
  const saved = disk.get(SNAPSHOT_KEY);
  return saved ? JSON.parse(String(saved)).clientState.mutations.length : 0;
}

function startApp() {
  let client: QueryClient | undefined;

  function CaptureClient() {
    client = useQueryClient();
    return null;
  }

  renderWithProviders(
    <ReactQueryProviderWrapper>
      <CaptureClient />
    </ReactQueryProviderWrapper>,
  );

  return () => client!;
}

function setBrowserOnline(online: boolean) {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(online);
}

let sentPins = 0;

beforeEach(() => {
  vi.stubGlobal("indexedDB", {});
  vi.stubGlobal("crypto", webcrypto);
  disk.clear();
  otherStores.clear();
  resetQueueStateForTests();
  sentPins = 0;
  setCacheIdentity("user-a");
  server.use(
    // The queue sends only for the account that made the change.
    http.get("*/api/auth/get-session", () =>
      HttpResponse.json({ user: { id: "user-a" }, session: {} }),
    ),
    http.put(`*/api/digital-cards/${CARD_ID}/pin`, () => {
      sentPins += 1;
      return navigator.onLine ? HttpResponse.json({}) : HttpResponse.error();
    }),
  );
});

afterEach(() => {
  onlineManager.setOnline(true);
  vi.useRealTimers();
});

describe("a start with the browser offline", () => {
  it("moves a card write saved by an older version into the queue and sends it once online", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await saveQueuedPin();
    setBrowserOnline(false);

    startApp();
    await waitFor(() => expect(getQueuedChanges()).toHaveLength(1));
    // Without an idle moment, so a reload before the next regular save cannot send the write again.
    await act(() => vi.advanceTimersByTimeAsync(1500));

    expect(getQueuedChanges()[0]?.change).toEqual({
      kind: "cardPin",
      cardId: CARD_ID,
      pinned: true,
    });
    expect(sentPins).toBe(0);
    expect(savedMutations()).toBe(0);

    setBrowserOnline(true);
    act(() => {
      window.dispatchEvent(new Event("online"));
    });

    await waitFor(() => expect(sentPins).toBe(1));
    await waitFor(() => expect(getQueuedChanges()).toHaveLength(0));
  });
});

describe("a saved cache that cannot be read", () => {
  it("reports it, tells the user and starts with a clean cache", async () => {
    disk.set(SNAPSHOT_KEY, "{ not json");

    const client = startApp();

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Spremljeni podaci s ovog uređaja nisu se mogli učitati.",
      ),
    );
    expect(Sentry.captureException).toHaveBeenCalledWith(
      expect.any(SyntaxError),
      expect.anything(),
    );
    expect(disk.has(SNAPSHOT_KEY)).toBe(false);
    expect(client().getQueryCache().getAll()).toEqual([]);
  });
});
