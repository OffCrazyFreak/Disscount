import { QueryClient, onlineManager } from "@tanstack/react-query";
import { http, HttpResponse } from "msw/http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { USER_QUERY_KEYS } from "@/lib/api/users/keys";
import type { UserDto } from "@/lib/api/types";
import { setCacheIdentity } from "@/lib/offline/cache/cache-identity";
import { withQueuedProfile } from "@/lib/offline/queue/cache/queue-cache";
import {
  getQueuedChanges,
  resetQueueStateForTests,
} from "@/lib/offline/queue/queue-state";
import {
  bindListQueue,
  sendQueuedChanges,
} from "@/lib/offline/queue/sending/queue-sender";
import { saveOrQueue } from "@/lib/offline/queue/sending/save-or-queue";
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
  bindListQueue(
    queryClient,
    (key) => key,
    async () => "same",
  );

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
    expect(sent).toEqual([
      rename.data,
      { stores: [{ storeApiId: "lidl", storeName: "lidl" }] },
    ]);
  });

  it("leaves a refusal to the form instead of queueing it", async () => {
    const queryClient = setUp();
    const refusal = new Error("username taken");

    await expect(
      saveOrQueue(queryClient, rename, () => Promise.reject(refusal)),
    ).rejects.toBe(refusal);

    expect(getQueuedChanges()).toHaveLength(0);
  });

  it("queues behind a waiting change, so the older value cannot win", async () => {
    const queryClient = setUp();
    const direct = vi.fn();
    server.use(http.patch("*/api/users/me", () => HttpResponse.error()));
    onlineManager.setOnline(false);
    await saveOrQueue(queryClient, rename, direct);
    onlineManager.setOnline(true);

    await saveOrQueue(queryClient, { kind: "pushHourPut", hour: 9 }, direct);

    expect(direct).not.toHaveBeenCalled();
  });
});
