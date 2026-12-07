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
import { OFFLINE_MUTATION_KEYS } from "@/lib/offline/writes/offline-mutation-keys";
import { registerOfflineMutationDefaults } from "@/lib/offline/writes/offline-mutations";
import { renderWithProviders } from "@/test/render";
import { server } from "@/test/msw-server";

const disk = vi.hoisted(() => new Map<string, unknown>());
vi.mock("idb-keyval", () => ({
  get: async (key: string) => disk.get(key),
  set: async (key: string, value: unknown) => void disk.set(key, value),
  del: async (key: string) => void disk.delete(key),
  keys: async () => [...disk.keys()],
  delMany: async (keys: string[]) => keys.forEach((key) => disk.delete(key)),
}));

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }));

const CARD_ID = "0f3a9d52-6c1e-4b7a-8e2d-9a4c5b6d7e81";
const SNAPSHOT_KEY = "pingai-react-query-cache:user-a";

async function saveQueuedPin() {
  onlineManager.setOnline(false);

  const before = new QueryClient();
  registerOfflineMutationDefaults(before, (key) => key);

  const pin = before.getMutationCache().build(before, {
    mutationKey: OFFLINE_MUTATION_KEYS.digitalCardPin,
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

function queuedWritesOnDisk(): number {
  const snapshot = JSON.parse(String(disk.get(SNAPSHOT_KEY)));
  return snapshot.clientState.mutations.length;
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
  disk.clear();
  sentPins = 0;
  setCacheIdentity("user-a");
  server.use(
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
  it("keeps a restored write queued and sends it once the browser is online", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await saveQueuedPin();
    setBrowserOnline(false);

    const client = startApp();
    await waitFor(() =>
      expect(client().getMutationCache().getAll()).toHaveLength(1),
    );
    // Past the snapshot's save throttle, so a dropped write would be gone from the disk too.
    await act(() => vi.advanceTimersByTimeAsync(1500));

    const [pin] = client().getMutationCache().getAll();
    expect(pin.state.isPaused).toBe(true);
    expect(sentPins).toBe(0);
    expect(queuedWritesOnDisk()).toBe(1);

    setBrowserOnline(true);
    act(() => {
      window.dispatchEvent(new Event("online"));
    });

    await waitFor(() => expect(sentPins).toBe(1));
    expect(pin.state.isPaused).toBe(false);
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
