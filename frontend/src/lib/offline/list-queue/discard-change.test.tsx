import { QueryClient, onlineManager } from "@tanstack/react-query";
import { http, HttpResponse } from "msw/http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SHOPPING_LIST_QUERY_KEYS } from "@/lib/api/shopping-lists/keys";
import type { ShoppingListDto } from "@/lib/api/types";
import { setCacheIdentity } from "@/lib/offline/cache/cache-identity";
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
vi.mock("idb-keyval", () => ({
  createStore: () => "store",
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
  bindListQueue(queryClient, (key) => key);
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
