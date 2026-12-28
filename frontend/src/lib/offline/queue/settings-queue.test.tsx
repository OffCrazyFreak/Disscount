import { QueryClient, onlineManager } from "@tanstack/react-query";
import { AxiosError, type AxiosResponse } from "axios";
import { http, HttpResponse } from "msw/http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { USER_QUERY_KEYS } from "@/lib/api/users/keys";
import type { UserDto } from "@/lib/api/types";
import {
  IDENTITY_STORAGE_KEY,
  setCacheIdentity,
} from "@/lib/offline/cache/cache-identity";
import { withQueuedProfile } from "@/lib/offline/queue/cache/queue-cache";
import {
  getQueuedChanges,
  resetQueueStateForTests,
} from "@/lib/offline/queue/queue-state";
import {
  bindListQueue,
  sendQueuedChanges,
} from "@/lib/offline/queue/sending/queue-sender";
import {
  SettingsSaveCanceled,
  saveOrQueue,
} from "@/lib/offline/queue/sending/save-or-queue";
import { setUnverifiedSession } from "@/lib/offline/queue/sending/unverified-session";
import { server } from "@/test/msw-server";

// Named .tsx only for the jsdom project: the API client sends the proxy headers only with a document.

const PROFILE = {
  id: "user-1",
  username: "ana",
  newsletterEnabledAt: null,
  feedbackContactEnabledAt: null,
  pinnedStores: [],
  pinnedPlaces: [],
} as unknown as UserDto;

function setUp() {
  const queryClient = new QueryClient();
  queryClient.setQueryData(USER_QUERY_KEYS.me, PROFILE);
  bindListQueue(queryClient, async () => "same");

  return queryClient;
}

const rename = {
  kind: "profilePatch",
  data: { username: "iva", newsletter: true },
} as const;

describe("settings saved without internet", () => {
  beforeEach(() => {
    resetQueueStateForTests();
    setCacheIdentity("user-1");
    // A retry left over from an earlier case finds no connection.
    server.use(http.patch("*/api/users/me", () => HttpResponse.error()));
  });

  afterEach(() => onlineManager.setOnline(true));

  it("queues the change, shows it, and sends it in order later", async () => {
    const sent: unknown[] = [];
    server.use(
      http.patch("*/api/users/me", async ({ request }) => {
        sent.push(await request.json());
        return HttpResponse.json(PROFILE);
      }),
      http.put("*/api/pinned-stores/bulk", async ({ request }) => {
        sent.push(await request.json());
        return HttpResponse.json([]);
      }),
    );
    const queryClient = setUp();
    const direct = vi.fn();
    onlineManager.setOnline(false);

    await saveOrQueue(queryClient, rename, direct);
    await saveOrQueue(
      queryClient,
      { kind: "pinnedStoresPut", chainCodes: ["lidl"] },
      direct,
    );

    expect(direct).not.toHaveBeenCalled();
    expect(queryClient.getQueryData(USER_QUERY_KEYS.me)).toMatchObject({
      username: "iva",
      pinnedStores: [{ storeApiId: "lidl" }],
    });
    // A fetch that answers with the old profile has the waiting changes laid over it.
    expect(withQueuedProfile(PROFILE).newsletterEnabledAt).not.toBeNull();

    onlineManager.setOnline(true);
    await sendQueuedChanges();

    await vi.waitFor(() => expect(getQueuedChanges()).toHaveLength(0));
    expect(sent).toHaveLength(2);
    expect(sent).toEqual(
      expect.arrayContaining([
        rename.data,
        { stores: [{ storeApiId: "lidl", storeName: "lidl" }] },
      ]),
    );
  });

  it("leaves a refusal to the form instead of queueing it", async () => {
    const queryClient = setUp();
    const refusal = new AxiosError("username taken", "409", undefined, null, {
      status: 409,
    } as AxiosResponse);

    await expect(
      saveOrQueue(queryClient, rename, () => Promise.reject(refusal)),
    ).rejects.toBe(refusal);

    expect(getQueuedChanges()).toHaveLength(0);
  });

  it("queues behind a waiting change, so the older value cannot win", async () => {
    const queryClient = setUp();
    const direct = vi.fn();
    onlineManager.setOnline(false);
    await saveOrQueue(queryClient, rename, direct);
    onlineManager.setOnline(true);

    await saveOrQueue(
      queryClient,
      { kind: "profilePatch", data: { username: "eva" } },
      direct,
    );

    expect(direct).not.toHaveBeenCalled();
  });

  it("never sends directly on a session nobody has checked", async () => {
    const queryClient = setUp();
    const direct = vi.fn();
    setUnverifiedSession(true);

    await saveOrQueue(queryClient, rename, direct);
    setUnverifiedSession(false);

    expect(direct).not.toHaveBeenCalled();
    expect(getQueuedChanges()).toHaveLength(1);
  });

  it("keeps the order when an earlier save fails after a newer one was made", async () => {
    const queryClient = setUp();
    let fail: (error: unknown) => void = () => {};
    const newer = vi.fn(async () => {});
    server.use(http.put("*/api/push/me/hour", () => HttpResponse.error()));

    const older = vi.fn(() => new Promise((_, reject) => (fail = reject)));

    const first = saveOrQueue(
      queryClient,
      { kind: "pushHourPut", hour: 9 },
      older,
    );
    const second = saveOrQueue(
      queryClient,
      { kind: "pushHourPut", hour: 10 },
      newer,
    );
    await vi.waitFor(() => expect(older).toHaveBeenCalled());
    onlineManager.setOnline(false);
    fail(new AxiosError("no answer"));
    await Promise.all([first, second]);

    expect(newer).not.toHaveBeenCalled();
    expect(getQueuedChanges().map((entry) => entry.change)).toEqual([
      { kind: "pushHourPut", hour: 9 },
      { kind: "pushHourPut", hour: 10 },
    ]);
  });

  it("persists an offline choice immediately but orders it after an earlier failed direct save", async () => {
    const client = setUp();
    const answer = Promise.withResolvers<void>();
    const older = vi.fn(() => answer.promise);
    const first = saveOrQueue(client, { kind: "pushHourPut", hour: 9 }, older);
    await vi.waitFor(() => expect(older).toHaveBeenCalledOnce());
    onlineManager.setOnline(false);
    await saveOrQueue(client, { kind: "pushHourPut", hour: 10 }, vi.fn());
    expect(getQueuedChanges()).toHaveLength(1);
    answer.reject(new AxiosError("offline"));
    await first;
    expect(getQueuedChanges().map((entry) => entry.change)).toEqual([
      { kind: "pushHourPut", hour: 9 },
      { kind: "pushHourPut", hour: 10 },
    ]);
  });

  it("does not mistake unreadable storage for another login", async () => {
    const client = setUp();
    const direct = vi.fn();
    const read = vi
      .spyOn(Storage.prototype, "getItem")
      .mockImplementation(() => {
        throw new Error("blocked");
      });
    try {
      await saveOrQueue(client, rename, direct);
      expect(direct).toHaveBeenCalledOnce();
    } finally {
      read.mockRestore();
    }
  });

  it("waits behind another tab's replay before making a direct save", async () => {
    const queryClient = setUp();
    const direct = vi.fn(async () => {});
    const gate = Promise.withResolvers<void>();
    const request = vi.fn(async (_key: string, run: () => Promise<void>) => {
      await gate.promise;
      return run();
    });
    vi.stubGlobal("navigator", { locks: { request } });
    try {
      const saving = saveOrQueue(queryClient, rename, direct);
      const later = saveOrQueue(queryClient, rename, direct);
      expect(request).toHaveBeenCalledTimes(2);
      await vi.waitFor(() =>
        expect(request).toHaveBeenCalledWith(
          "pingai-list-queue:user-1",
          expect.any(Function),
        ),
      );
      expect(direct).not.toHaveBeenCalled();
      gate.resolve();
      await Promise.all([saving, later]);
      expect(direct).toHaveBeenCalledTimes(2);
    } finally {
      gate.resolve();
      vi.unstubAllGlobals();
    }
  });

  it("keeps a restored counter when another tab saved in the same millisecond", async () => {
    const { queueChange } = await import("./queue-change");
    const { orderAt } = await import("./queued-change");
    onlineManager.setOnline(false);
    const client = setUp();
    const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 1000);
    try {
      const first = await queueChange(client, rename);
      const time = Number(first.order.split(":")[0]);
      const restored = await queueChange(client, rename, {
        order: orderAt(time, 777),
      });
      expect((await queueChange(client, rename)).order > restored.order).toBe(
        true,
      );
    } finally {
      clock.mockRestore();
    }
  });

  it("stores an offline edit without waiting for another tab to finish sending", async () => {
    onlineManager.setOnline(false);
    const client = setUp();
    vi.stubGlobal("navigator", { locks: { request: vi.fn() } });
    try {
      await saveOrQueue(client, rename, vi.fn());
      expect(getQueuedChanges()).toHaveLength(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("saves for the active account when a full device kept the anonymous pin", async () => {
    const client = setUp();
    setCacheIdentity(null);
    const write = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new Error("full");
      });
    try {
      setCacheIdentity("user-1");
      const direct = vi.fn();
      await saveOrQueue(client, rename, direct);
      expect(direct).toHaveBeenCalledOnce();
    } finally {
      write.mockRestore();
      setCacheIdentity("user-1");
    }
  });

  it("checks the shared identity after another tab releases the lock", async () => {
    const client = setUp();
    const direct = vi.fn();
    vi.stubGlobal("navigator", {
      locks: {
        request: async (_key: string, run: () => Promise<void>) => {
          localStorage.setItem(IDENTITY_STORAGE_KEY, "user-2");
          return run();
        },
      },
    });
    try {
      await expect(saveOrQueue(client, rename, direct)).rejects.toBeInstanceOf(
        SettingsSaveCanceled,
      );
      expect(direct).not.toHaveBeenCalled();
      expect(getQueuedChanges()).toHaveLength(0);
    } finally {
      vi.unstubAllGlobals();
      setCacheIdentity("user-1");
    }
  });

  it("drops a save whose account changed while the request hung", async () => {
    const queryClient = setUp();

    await expect(
      saveOrQueue(queryClient, rename, async () => {
        setCacheIdentity("user-2");
        throw new AxiosError("no answer");
      }),
    ).rejects.toBeInstanceOf(SettingsSaveCanceled);

    expect(getQueuedChanges()).toHaveLength(0);
  });

  it("queues a save the server could not be reached for", async () => {
    const queryClient = setUp();
    const unreachable = new AxiosError("bad gateway", "502", undefined, null, {
      status: 502,
    } as AxiosResponse);

    await saveOrQueue(queryClient, rename, () => Promise.reject(unreachable));

    expect(getQueuedChanges()).toHaveLength(1);
  });
});
