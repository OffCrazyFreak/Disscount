import { QueryClient, onlineManager } from "@tanstack/react-query";
import { http, HttpResponse } from "msw/http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SHOPPING_LIST_QUERY_KEYS } from "@/lib/api/shopping-lists/keys";
import { WatchType, type ShoppingListDto } from "@/lib/api/types";
import { setCacheIdentity } from "@/lib/offline/cache/cache-identity";
import { trackPurge } from "@/lib/offline/cache/purge-gate";
import { discardQueuedChange } from "@/lib/offline/list-queue/discard-change";
import { listChanges } from "@/lib/offline/list-queue/list-changes";
import {
  bindListQueue,
  sendQueuedChanges,
} from "@/lib/offline/list-queue/queue-sender";
import {
  deleteQueueExceptFor,
  readQueuedChanges,
} from "@/lib/offline/list-queue/queue-store";
import {
  getQueuedChanges,
  refreshQueuedChanges,
  resetQueueStateForTests,
} from "@/lib/offline/list-queue/queue-state";
import { server } from "@/test/msw-server";

// Named .tsx only for the jsdom project, like the queue's own test.

const disk = vi.hoisted(() => new Map<string, unknown>());
const failingReads = vi.hoisted(() => ({ on: false }));
vi.mock("idb-keyval", () => ({
  createStore: () => "store",
  get: async (key: string) => {
    if (failingReads.on) throw new DOMException("gone", "UnknownError");
    return disk.get(key);
  },
  set: async (key: string, value: unknown) => void disk.set(key, value),
  del: async (key: string) => void disk.delete(key),
  delMany: async (keys: string[]) => keys.forEach((key) => disk.delete(key)),
  entries: async () => [...disk.entries()],
}));
vi.mock("@/lib/offline/card-photos/idb-transactions", () => ({
  updateIfPresent: async (
    key: string,
    _store: unknown,
    updater: (value: unknown) => unknown,
  ) => {
    if (disk.has(key)) disk.set(key, updater(disk.get(key)));
  },
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

const LIST_ID = "5b0e6c1a-7d2f-4e8a-9c3b-1f4d6a8e2c70";
let sentPaths: string[] = [];

function newClient() {
  const queryClient = new QueryClient();
  bindListQueue(
    queryClient,
    (key) => key,
    async () => "same",
  );
  queryClient.setQueryData(SHOPPING_LIST_QUERY_KEYS.me, []);
  return queryClient;
}

function listOf(queryClient: QueryClient, listId: string) {
  return queryClient.getQueryData<ShoppingListDto>(
    SHOPPING_LIST_QUERY_KEYS.byId(listId),
  );
}

beforeEach(async () => {
  vi.stubGlobal("indexedDB", {});
  disk.clear();
  failingReads.on = false;
  sentPaths = [];
  resetQueueStateForTests();
  setCacheIdentity("user-a");
  onlineManager.setOnline(false);
  await refreshQueuedChanges();
  server.use(
    http.all("*/api/*", ({ request }) => {
      sentPaths.push(new URL(request.url).pathname);
      return HttpResponse.json({});
    }),
  );
});

afterEach(() => {
  vi.useRealTimers();
  onlineManager.setOnline(true);
});

describe("discarding a queued change", () => {
  it("drops a list made offline with the items added to it, and never sends them", async () => {
    const queryClient = newClient();
    const changes = listChanges(queryClient);
    const listId = await changes.createList({ title: "Vikend" });
    await changes.addItem(listId, {
      name: "Kruh",
      amount: 2,
      isChecked: false,
    });

    const [create] = getQueuedChanges();
    await discardQueuedChange(queryClient, create);

    expect(await readQueuedChanges()).toEqual([]);
    expect(getQueuedChanges()).toEqual([]);
    expect(
      queryClient.getQueryData<ShoppingListDto[]>(SHOPPING_LIST_QUERY_KEYS.me),
    ).toEqual([]);
    expect(listOf(queryClient, listId)).toBeUndefined();

    onlineManager.setOnline(true);
    await sendQueuedChanges();
    expect(sentPaths).toEqual([]);
  });

  it("takes an added item off the list with the later tick, and keeps other changes", async () => {
    const queryClient = newClient();
    const changes = listChanges(queryClient);
    const listId = await changes.createList({ title: "Vikend" });
    const { itemId } = await changes.addItem(listId, {
      name: "Kruh",
      amount: 1,
      isChecked: false,
    });
    await changes.updateItem(listId, itemId, { isChecked: true });

    const add = getQueuedChanges().find(
      (entry) => entry.change.kind === "itemPut",
    )!;
    await discardQueuedChange(queryClient, add);

    expect(
      (await readQueuedChanges()).map((entry) => entry.change.kind),
    ).toEqual(["listPut"]);
    expect(listOf(queryClient, listId)?.items).toEqual([]);
  });

  it("drops only the edit itself when it is not a create", async () => {
    const queryClient = newClient();
    const changes = listChanges(queryClient);
    await changes.updateList(LIST_ID, { title: "Prvi" });
    await changes.deleteList(LIST_ID);

    const [rename] = getQueuedChanges();
    await discardQueuedChange(queryClient, rename);

    expect(
      (await readQueuedChanges()).map((entry) => entry.change.kind),
    ).toEqual(["listDelete"]);
  });
});

describe("discarding while the queue sends", () => {
  it("never sends a change discarded while it waited for a retry", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const queryClient = newClient();
    await listChanges(queryClient).updateList(LIST_ID, { title: "Prvi" });
    const [rename] = getQueuedChanges();
    server.use(
      http.all("*/api/*", ({ request }) => {
        sentPaths.push(new URL(request.url).pathname);
        return HttpResponse.json({ status: 503 }, { status: 503 });
      }),
    );

    onlineManager.setOnline(true);
    const run = sendQueuedChanges();
    await vi.waitFor(() => expect(sentPaths).toHaveLength(1));
    await discardQueuedChange(queryClient, rename);
    await vi.advanceTimersByTimeAsync(60_000);
    await run;

    expect(sentPaths).toHaveLength(1);
    vi.useRealTimers();
  });

  it("keeps a watch and its later removal when only a threshold edit is discarded", async () => {
    const queryClient = newClient();
    const changes = listChanges(queryClient);
    await changes.saveWatch({
      productApiId: "3850000000001",
      watchType: WatchType.percentage,
      thresholdValue: 10,
    });
    const [put] = getQueuedChanges();
    await changes.removeWatch(
      put.change.kind === "watchPut" ? put.change.watchId : "",
    );

    const [edit] = getQueuedChanges();
    await discardQueuedChange(queryClient, edit);

    expect(
      (await readQueuedChanges()).map((entry) => entry.change.kind),
    ).toEqual(["watchDelete"]);
  });
});

describe("discarding at the edges", () => {
  it("keeps a change discarded before its first disk write from coming back", async () => {
    // A purge still running holds the disk write back, as on an account switch.
    let finishPurge = () => {};
    trackPurge(new Promise<void>((resolve) => (finishPurge = resolve)));
    const queryClient = newClient();
    const queued = listChanges(queryClient).updateList(LIST_ID, {
      title: "Prvi",
    });
    await vi.waitFor(() => expect(getQueuedChanges()).toHaveLength(1));

    await discardQueuedChange(queryClient, getQueuedChanges()[0]);
    finishPurge();
    await queued;

    expect(await readQueuedChanges()).toEqual([]);
    expect(getQueuedChanges()).toEqual([]);
  });

  it("keeps an item added and discarded before its first disk write from coming back", async () => {
    let finishPurge = () => {};
    trackPurge(new Promise<void>((resolve) => (finishPurge = resolve)));
    const queryClient = newClient();
    const queued = listChanges(queryClient).addItem(LIST_ID, {
      name: "Mlijeko",
      amount: 1,
      isChecked: false,
    });
    await vi.waitFor(() => expect(getQueuedChanges()).toHaveLength(1));

    await discardQueuedChange(queryClient, getQueuedChanges()[0]);
    finishPurge();
    await queued;

    expect(await readQueuedChanges()).toEqual([]);
    expect(getQueuedChanges()).toEqual([]);
  });

  it("drops an item added to a list whose writes both still wait, when the list is discarded", async () => {
    let finishPurge = () => {};
    trackPurge(new Promise<void>((resolve) => (finishPurge = resolve)));
    const queryClient = newClient();
    const changes = listChanges(queryClient);
    const listCreated = changes.createList({ title: "Novi" });
    await vi.waitFor(() => expect(getQueuedChanges()).toHaveLength(1));
    const [create] = getQueuedChanges();
    const listId = "listId" in create.change ? create.change.listId : "";
    const itemAdded = changes.addItem(listId, {
      name: "Mlijeko",
      amount: 1,
      isChecked: false,
    });
    await vi.waitFor(() => expect(getQueuedChanges()).toHaveLength(2));

    await discardQueuedChange(queryClient, create);
    finishPurge();
    await Promise.allSettled([listCreated, itemAdded]);

    expect(await readQueuedChanges()).toEqual([]);
  });

  it("still sends a change when the discard check cannot read the disk", async () => {
    await listChanges(newClient()).updateList(LIST_ID, { title: "Prvi" });
    failingReads.on = true;

    onlineManager.setOnline(true);
    await sendQueuedChanges();

    expect(sentPaths).toEqual([`/api/shopping-lists/${LIST_ID}`]);
  });
});

describe("a different account signing in", () => {
  it("drops what other accounts left unsent and keeps its own", async () => {
    const changes = listChanges(newClient());
    await changes.updateList(LIST_ID, { title: "Od A" });
    setCacheIdentity("user-b");
    await listChanges(newClient()).updateList(LIST_ID, { title: "Od B" });

    await deleteQueueExceptFor("user-b");

    expect(await readQueuedChanges("user-a")).toEqual([]);
    expect(await readQueuedChanges("user-b")).toHaveLength(1);
  });
});
