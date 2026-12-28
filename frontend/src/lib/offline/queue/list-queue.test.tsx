import { QueryClient, onlineManager } from "@tanstack/react-query";
import { http, HttpResponse } from "msw/http";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NOTIFICATION_QUERY_KEYS } from "@/lib/api/notifications/keys";
import { SHOPPING_LIST_QUERY_KEYS } from "@/lib/api/shopping-lists/keys";
import { WATCHLIST_QUERY_KEYS } from "@/lib/api/watchlist/keys";
import {
  WatchType,
  type BellDto,
  type ShoppingListDto,
  type WatchlistItemDto,
} from "@/lib/api/types";
import { setPendingSignOut } from "@/utils/browser/storage/auth";
import { setCacheIdentity } from "@/lib/offline/cache/cache-identity";
import { cardChanges } from "@/lib/offline/queue/card-changes";
import { listChanges } from "@/lib/offline/queue/list-changes";
import {
  sendQueuedChanges,
  bindListQueue,
  holdForForm,
} from "@/lib/offline/queue/sending/queue-sender";
import { setOnRefused } from "@/lib/offline/queue/sending/drop-refused";
import { discardQueuedChange } from "@/lib/offline/queue/discard-change";
import {
  getQueuedChanges,
  refreshQueuedChanges,
  resetQueueStateForTests,
} from "@/lib/offline/queue/queue-state";
import {
  deleteQueueForIdentity,
  resetQueueStoreForTests,
  readQueuedChanges,
} from "@/lib/offline/queue/queue-store";
import { SEND_TIMEOUT_MS } from "@/lib/api/send-signal";
import {
  withQueuedList,
  withQueuedLists,
  withQueuedCardsInBell,
} from "@/lib/offline/queue/cache/queue-cache";
import {
  expiringCard,
  priceDrop,
  shopPrice,
  watchedItem,
} from "@/test/fixtures/bell-fixtures";
import { addDays, zagrebClock } from "@/lib/store-hours/zagreb-clock";
import { server } from "@/test/msw-server";

// Named .tsx only for the jsdom project: the API client sends the proxy headers only with a document.

const disk = vi.hoisted(() => new Map<string, unknown>());
const browser = vi.hoisted(() => ({
  refusesStorage: false,
  failedWrites: 0,
  failedDeletes: 0,
  failedUpdates: 0,
}));
vi.mock("idb-keyval", () => ({
  createStore: () => "store",
  get: async (key: string) => disk.get(key),
  set: async (key: string, value: unknown) => {
    if (browser.refusesStorage)
      throw new DOMException("denied", "SecurityError");
    if (browser.failedWrites > 0) {
      browser.failedWrites -= 1;
      throw new DOMException("full", "QuotaExceededError");
    }
    disk.set(key, value);
  },
  del: async (key: string) => {
    if (browser.failedDeletes > 0) {
      browser.failedDeletes -= 1;
      throw new DOMException("aborted", "AbortError");
    }
    disk.delete(key);
  },
  delMany: async (keys: string[]) => {
    if (browser.failedDeletes > 0) {
      browser.failedDeletes -= 1;
      throw new DOMException("aborted", "AbortError");
    }
    keys.forEach((key) => disk.delete(key));
  },
  entries: async () => [...disk.entries()],
}));
vi.mock("@/lib/offline/card-photos/idb-transactions", () => ({
  updateIfPresent: async (
    key: string,
    _store: unknown,
    updater: (value: unknown) => unknown,
  ) => {
    if (browser.failedUpdates > 0) {
      browser.failedUpdates -= 1;
      throw new DOMException("aborted", "AbortError");
    }
    if (disk.has(key)) disk.set(key, updater(disk.get(key)));
  },
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

const LIST_ID = "5b0e6c1a-7d2f-4e8a-9c3b-1f4d6a8e2c70";

interface ISent {
  method: string;
  path: string;
  body: unknown;
}

let sent: ISent[] = [];

function record(
  answer: (request: ISent) => Response | undefined = () => undefined,
) {
  server.use(
    http.all("*/api/*", async ({ request }) => {
      const text = await request.text();
      const entry = {
        method: request.method,
        path: new URL(request.url).pathname,
        body: text ? JSON.parse(text) : undefined,
      };
      sent.push(entry);
      return answer(entry) ?? HttpResponse.json(echo(entry));
    }),
  );
}

// Answers in the DTO shape the query functions parse.
function echo({ method, path, body }: ISent) {
  if (method === "DELETE") return null;
  const parts = path.split("/");
  const id = parts.at(-1);
  const stamp = "2026-12-06T10:00:00";

  if (path.startsWith("/api/watchlist/")) {
    return {
      id,
      userId: "user-a",
      createdAt: stamp,
      updatedAt: null,
      ...(body as object),
    };
  }
  if (path.includes("/items/")) {
    return {
      id,
      shoppingListId: parts[3],
      name: "x",
      amount: 1,
      isChecked: false,
      ean: null,
      brand: null,
      quantity: null,
      unit: null,
      chainCode: null,
      avgPrice: null,
      storePrice: null,
      createdAt: stamp,
      updatedAt: stamp,
      updatedByUserId: null,
      ...(body as object),
    };
  }
  return {
    id,
    title: "x",
    ownerId: "user-a",
    linkAccess: "NONE",
    myAccess: "OWNER",
    aisleOrder: null,
    createdAt: stamp,
    updatedAt: stamp,
    items: [],
    ...(body as object),
  };
}

function problem(status: number) {
  return HttpResponse.json({ status }, { status });
}

function seedList(queryClient: QueryClient) {
  queryClient.setQueryData<ShoppingListDto>(
    SHOPPING_LIST_QUERY_KEYS.byId(LIST_ID),
    {
      id: LIST_ID,
      title: "Tjedna kupnja",
      ownerId: "user-a",
      linkAccess: "NONE",
      myAccess: "OWNER",
      aisleOrder: null,
      createdAt: "2026-12-01T10:00:00",
      updatedAt: "2026-12-01T10:00:00",
      items: [],
    },
  );
}

function newClient() {
  const queryClient = new QueryClient();
  bindListQueue(queryClient, async () => "same");
  return queryClient;
}

beforeEach(async () => {
  // The store falls back to memory without IndexedDB, so the tests pretend it exists and read the mocked map.
  vi.stubGlobal("indexedDB", {});
  disk.clear();
  browser.refusesStorage = false;
  browser.failedWrites = 0;
  browser.failedDeletes = 0;
  browser.failedUpdates = 0;
  sent = [];
  resetQueueStateForTests();
  vi.mocked(toast.error).mockClear();
  setCacheIdentity("user-a");
  onlineManager.setOnline(true);
  await refreshQueuedChanges();
});

afterEach(() => {
  setOnRefused(undefined);
  vi.useRealTimers();
  onlineManager.setOnline(true);
});

describe("the list queue", () => {
  it("reports only the skipped edits when shopping access still allows a tick", async () => {
    onlineManager.setOnline(false);
    const client = newClient();
    const report = vi.fn();
    seedList(client);
    const key = SHOPPING_LIST_QUERY_KEYS.byId(LIST_ID);
    const list = client.getQueryData<ShoppingListDto>(key)!;
    const { countRefusalsTold } = await import("./sending/refusal-count");
    const before = countRefusalsTold();
    const bread = echo({
      method: "PATCH",
      path: "/api/shopping-lists/" + LIST_ID + "/items/bread",
      body: { name: "Bread", amount: 2 },
    });
    client.setQueryData(key, { ...list, items: [bread] });

    await listChanges(client).updateItem(LIST_ID, "bread", {
      isChecked: true,
      name: "Beer",
      amount: 9,
      brand: null,
    });
    record((request) =>
      HttpResponse.json({
        ...echo(request),
        name: "Bread",
        amount: 2,
        isChecked: true,
      }),
    );
    onlineManager.setOnline(true);
    await sendQueuedChanges();
    await sendQueuedChanges();
    expect(sent).toHaveLength(1);
    expect(client.getQueryData<ShoppingListDto>(key)?.items[0]).toMatchObject({
      name: "Bread",
      amount: 2,
      isChecked: true,
    });
    setOnRefused(report);
    expect(countRefusalsTold()).toBe(before + 1);
    expect(report).toHaveBeenCalledOnce();
    expect(report.mock.calls[0][0][0].skipped).toEqual({
      itemName: "Bread",
      fields: ["name", "amount"],
    });
    expect(await readQueuedChanges()).toEqual([]);
  });

  it("keeps a successful tick and a normalized name quiet", async () => {
    onlineManager.setOnline(false);
    const client = newClient();
    const report = vi.fn();
    setOnRefused(report);
    await listChanges(client).updateItem(LIST_ID, "bread", {
      isChecked: true,
      name: " Bread ",
    });
    record((request) => HttpResponse.json({ ...echo(request), name: "Bread" }));
    onlineManager.setOnline(true);
    await sendQueuedChanges();
    expect(sent).toHaveLength(1);
    expect(report).not.toHaveBeenCalled();
  });

  it("stops a checked batch when another tab signs out after its first request", async () => {
    onlineManager.setOnline(false);
    const client = newClient();
    const changes = listChanges(client);
    await changes.updateList(LIST_ID, { title: "First" });
    await changes.updateList(LIST_ID, { title: "Second" });
    record(() => {
      setPendingSignOut({
        userId: "user-a",
        sessionId: "session-1",
        isServerEnded: false,
      });
      return undefined;
    });
    try {
      onlineManager.setOnline(true);
      await sendQueuedChanges();
      expect(sent).toHaveLength(1);
      expect(await readQueuedChanges("user-a")).toHaveLength(1);
    } finally {
      setPendingSignOut(null);
    }
  });

  it("keeps the time the list last came from the server when a change is made offline", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    onlineManager.setOnline(false);
    const queryClient = newClient();
    seedList(queryClient);
    const key = SHOPPING_LIST_QUERY_KEYS.byId(LIST_ID);
    const fetchedAt = queryClient.getQueryState(key)?.dataUpdatedAt;

    vi.setSystemTime(Date.now() + 60_000);
    await listChanges(queryClient).addItem(LIST_ID, {
      name: "Kruh",
      amount: 1,
      isChecked: false,
    });

    expect(queryClient.getQueryData<ShoppingListDto>(key)?.items).toHaveLength(
      1,
    );
    expect(queryClient.getQueryState(key)?.dataUpdatedAt).toBe(fetchedAt);
  });

  it("keeps the time the watchlist last came from the server when a watch is saved offline", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    onlineManager.setOnline(false);
    const queryClient = newClient();
    queryClient.setQueryData(WATCHLIST_QUERY_KEYS.me, []);
    const fetchedAt = queryClient.getQueryState(
      WATCHLIST_QUERY_KEYS.me,
    )?.dataUpdatedAt;

    vi.setSystemTime(Date.now() + 60_000);
    await listChanges(queryClient).saveWatch({
      productApiId: "3850000000000",
      watchType: WatchType.percentage,
      thresholdValue: 10,
    });

    expect(
      queryClient.getQueryState(WATCHLIST_QUERY_KEYS.me)?.dataUpdatedAt,
    ).toBe(fetchedAt);
  });

  it("takes a product's offer out of the bell with its last rule, keeping one watched under another barcode", async () => {
    onlineManager.setOnline(false);
    const queryClient = newClient();
    const [oldMilk, milk, coffee] = ["old-milk", "milk", "coffee"].map(
      (ean) => watchedItem(ean).watchlistItems[0],
    );
    const milkOffer = priceDrop("milk", [shopPrice("lidl", 240)], {
      productApiIds: ["old-milk", "milk"],
    });
    queryClient.setQueryData(WATCHLIST_QUERY_KEYS.me, [oldMilk, milk, coffee]);
    queryClient.setQueryData<BellDto>(NOTIFICATION_QUERY_KEYS.bell, {
      priceDrops: [milkOffer, priceDrop("coffee", [shopPrice("lidl", 240)])],
      expiringCards: [],
      watchedPrices: [],
    });

    function offered() {
      return queryClient
        .getQueryData<BellDto>(NOTIFICATION_QUERY_KEYS.bell)
        ?.priceDrops.map((drop) => drop.name);
    }

    const changes = listChanges(queryClient);
    await changes.removeWatch(oldMilk.id);
    expect(offered()).toEqual(["milk", "coffee"]);

    await changes.removeWatch(milk.id);
    expect(offered()).toEqual(["coffee"]);
  });

  it("renames an ending card in the bell offline, and drops it once its date changes or it is archived", async () => {
    onlineManager.setOnline(false);
    const queryClient = newClient();
    const [gift, voucher] = ["Poklon", "Bon"].map((name) =>
      expiringCard(name, "2026-12-31"),
    );
    queryClient.setQueryData<BellDto>(NOTIFICATION_QUERY_KEYS.bell, {
      priceDrops: [],
      expiringCards: [gift, voucher],
      watchedPrices: [],
    });
    const changes = cardChanges(queryClient);

    function shown() {
      return queryClient
        .getQueryData<BellDto>(NOTIFICATION_QUERY_KEYS.bell)
        ?.expiringCards.map((card) => card.cardName);
    }

    function save(cardName: string, expiresOn: string) {
      return changes.saveCard({
        cardId: gift.cardId,
        isNew: false,
        data: {
          cardName,
          cardType: "gift",
          storeName: "dm",
          codeValue: "123",
          codeType: "unknown",
          cardColor: "#3F51B5",
          expiresOn,
        },
      });
    }

    await save("Za mamu", "2026-12-31");
    expect(shown()).toEqual(["Za mamu", "Bon"]);

    await changes.pinCard(voucher.cardId, true);
    await changes.archiveCard(voucher.cardId, false);
    const inThreeDays = addDays(zagrebClock(new Date()).date, 3);
    await save("Za mamu", inThreeDays);
    expect(shown()).toEqual(["Za mamu", "Bon"]);

    await save("Za mamu", addDays(inThreeDays, 5));
    expect(shown()).toEqual(["Bon"]);

    await changes.archiveCard(voucher.cardId, true);
    expect(shown()).toEqual([]);

    // The server answers before it has heard of either change.
    const answer = {
      priceDrops: [],
      expiringCards: [gift, voucher],
      watchedPrices: [],
    };
    expect(withQueuedCardsInBell(answer).expiringCards).toEqual([]);
  });

  it("sends a list's changes one at a time, in the order they were made", async () => {
    record();
    onlineManager.setOnline(false);
    const changes = listChanges(newClient());

    await changes.updateList(LIST_ID, { title: "Tjedna kupnja" });
    const { itemId } = await changes.addItem(LIST_ID, {
      name: "Mlijeko",
      amount: 1,
      isChecked: false,
    });
    await changes.updateItem(LIST_ID, itemId, { isChecked: true });
    await changes.deleteItem(LIST_ID, itemId);

    onlineManager.setOnline(true);
    await sendQueuedChanges();

    expect(sent.map(({ method, path }) => `${method} ${path}`)).toEqual([
      `PUT /api/shopping-lists/${LIST_ID}`,
      `PUT /api/shopping-lists/${LIST_ID}/items/${itemId}`,
      `PATCH /api/shopping-lists/${LIST_ID}/items/${itemId}`,
      `DELETE /api/shopping-lists/${LIST_ID}/items/${itemId}`,
    ]);
    expect(sent[2].body).toEqual({ isChecked: true });
    expect(await readQueuedChanges()).toEqual([]);
  });

  it("shows a list created offline with its item at once, then sends the list before the item", async () => {
    record();
    onlineManager.setOnline(false);
    const queryClient = newClient();
    queryClient.setQueryData(SHOPPING_LIST_QUERY_KEYS.me, []);
    const changes = listChanges(queryClient);

    const { listId } = await changes.createList({ title: "Vikend" });
    const { itemId } = await changes.addItem(listId, {
      name: "Kruh",
      amount: 2,
      isChecked: false,
    });

    expect(sent).toEqual([]);
    const lists = queryClient.getQueryData<ShoppingListDto[]>(
      SHOPPING_LIST_QUERY_KEYS.me,
    );
    expect(lists?.[0]).toMatchObject({ id: listId, title: "Vikend" });
    expect(
      queryClient.getQueryData<ShoppingListDto>(
        SHOPPING_LIST_QUERY_KEYS.byId(listId),
      )?.items,
    ).toMatchObject([{ id: itemId, name: "Kruh", amount: 2 }]);

    onlineManager.setOnline(true);
    await sendQueuedChanges();

    expect(sent.map(({ path }) => path)).toEqual([
      `/api/shopping-lists/${listId}`,
      `/api/shopping-lists/${listId}/items/${itemId}`,
    ]);
  });

  it("raises the amount of a product already on the list instead of adding a row", async () => {
    record();
    onlineManager.setOnline(false);
    const queryClient = newClient();
    seedList(queryClient);
    const changes = listChanges(queryClient);
    const first = await changes.addItem(LIST_ID, {
      name: "Mlijeko",
      ean: "3850123456789",
      amount: 2,
      isChecked: false,
    });

    const second = await changes.addItem(LIST_ID, {
      name: "Mlijeko 1L",
      ean: "3850123456789",
      amount: 3,
      isChecked: false,
    });

    expect(second).toMatchObject({ itemId: first.itemId, merged: true });
    expect(
      queryClient.getQueryData<ShoppingListDto>(
        SHOPPING_LIST_QUERY_KEYS.byId(LIST_ID),
      )?.items,
    ).toMatchObject([{ id: first.itemId, amount: 5 }]);
    expect(getQueuedChanges().at(-1)?.change).toEqual({
      kind: "itemPatch",
      listId: LIST_ID,
      itemId: first.itemId,
      data: { amount: 5, ean: "3850123456789", name: "Mlijeko 1L" },
    });
  });

  it("retries a temporary error with a growing delay until it lands", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let answers = [503, 502];
    record(() => {
      const status = answers[0];
      answers = answers.slice(1);
      return status ? problem(status) : undefined;
    });
    onlineManager.setOnline(false);
    await listChanges(newClient()).updateList(LIST_ID, { title: "Popis" });

    onlineManager.setOnline(true);
    const settled = sendQueuedChanges();
    await vi.advanceTimersByTimeAsync(1000 + 2000);
    await settled;

    expect(sent).toHaveLength(3);
    expect(await readQueuedChanges()).toEqual([]);
  });

  it("keeps a change that never lands as waiting, for the next reconnect", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    record(() => problem(503));
    onlineManager.setOnline(false);
    await listChanges(newClient()).updateList(LIST_ID, { title: "Popis" });

    onlineManager.setOnline(true);
    const settled = sendQueuedChanges();
    await vi.advanceTimersByTimeAsync(60_000);
    await settled;

    expect(sent).toHaveLength(5);
    expect(await readQueuedChanges()).toMatchObject([{ status: "pending" }]);
  });

  it("tells a refused change once, drops it and sends the ones after it", async () => {
    record(({ method }) => (method === "PUT" ? problem(422) : undefined));
    const told = vi.fn();
    setOnRefused(told);
    onlineManager.setOnline(false);
    const changes = listChanges(newClient());
    await changes.updateList(LIST_ID, { title: "Popis" });
    await changes.deleteList(LIST_ID);

    onlineManager.setOnline(true);
    await sendQueuedChanges();

    expect(sent.map(({ method }) => method)).toEqual(["PUT", "DELETE"]);
    expect(told).toHaveBeenCalledOnce();
    expect(told.mock.calls[0][0]).toMatchObject([
      { entry: { change: { kind: "listPut" } } },
    ]);
    expect(await readQueuedChanges()).toEqual([]);
    expect(getQueuedChanges()).toEqual([]);
  });

  it("tells a change refused before this start on the next send", async () => {
    record(() => problem(422));
    onlineManager.setOnline(false);
    await listChanges(newClient()).updateList(LIST_ID, { title: "Odbijeno" });
    onlineManager.setOnline(true);
    await sendQueuedChanges();
    expect(await readQueuedChanges()).toMatchObject([{ status: "failed" }]);

    const told = vi.fn();
    setOnRefused(told);
    await sendQueuedChanges();

    expect(told).toHaveBeenCalledOnce();
    expect(await readQueuedChanges()).toEqual([]);
  });

  it("refuses a change waiting over a week without sending it", async () => {
    vi.useFakeTimers({
      toFake: ["Date"],
      now: new Date("2026-12-01T10:00:00Z"),
    });
    record();
    onlineManager.setOnline(false);
    await listChanges(newClient()).updateList(LIST_ID, { title: "Popis" });

    vi.setSystemTime(new Date("2026-12-08T10:00:01Z"));
    onlineManager.setOnline(true);
    await sendQueuedChanges();

    expect(sent).toEqual([]);
    expect(getQueuedChanges()).toMatchObject([
      { status: "failed", change: { kind: "listPut" } },
    ]);
  });

  it("holds the queue while the session has ended, and sends nothing as a guest", async () => {
    record();
    onlineManager.setOnline(false);
    const queryClient = new QueryClient();
    bindListQueue(queryClient, async () => "other");
    await listChanges(queryClient).deleteList(LIST_ID);

    onlineManager.setOnline(true);
    await sendQueuedChanges();

    expect(sent).toEqual([]);
    expect(await readQueuedChanges()).toMatchObject([{ status: "pending" }]);
  });

  it("counts a delete of something already gone as done", async () => {
    record(() => problem(404));
    onlineManager.setOnline(false);
    await listChanges(newClient()).deleteItem(LIST_ID, "gone-item");

    onlineManager.setOnline(true);
    await sendQueuedChanges();

    expect(sent).toHaveLength(1);
    expect(await readQueuedChanges()).toEqual([]);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("stops at a missing network and keeps everything queued", async () => {
    server.use(http.all("*/api/*", () => HttpResponse.error()));
    onlineManager.setOnline(false);
    const changes = listChanges(newClient());
    await changes.updateList(LIST_ID, { title: "Popis" });
    await changes.deleteList(LIST_ID);

    onlineManager.setOnline(true);
    await sendQueuedChanges();

    expect(await readQueuedChanges()).toMatchObject([
      { status: "pending" },
      { status: "pending" },
    ]);
  });

  it("gives up on a request that never answers and keeps the change waiting", async () => {
    const timeout = new AbortController();
    const timeoutSpy = vi
      .spyOn(AbortSignal, "timeout")
      .mockReturnValue(timeout.signal);
    server.use(http.all("*/api/*", () => new Promise<Response>(() => {})));
    onlineManager.setOnline(false);
    await listChanges(newClient()).updateList(LIST_ID, { title: "Popis" });

    onlineManager.setOnline(true);
    const run = sendQueuedChanges();
    await vi.waitFor(() => expect(timeoutSpy).toHaveBeenCalled());
    timeout.abort(new DOMException("timed out", "TimeoutError"));
    await run;

    expect(timeoutSpy).toHaveBeenCalledWith(SEND_TIMEOUT_MS);
    expect(await readQueuedChanges()).toMatchObject([{ status: "pending" }]);
    timeoutSpy.mockRestore();
  });

  it("keeps the queue through a reload and layers it on the next fetch", async () => {
    onlineManager.setOnline(false);
    const changes = listChanges(newClient());
    await changes.updateList(LIST_ID, { title: "Novi naziv" });

    // A reload: memory is gone, only the disk is left.
    resetQueueStateForTests();
    await refreshQueuedChanges();

    expect(getQueuedChanges()).toHaveLength(1);
    expect(
      withQueuedList(
        {
          id: LIST_ID,
          title: "Stari naziv",
          ownerId: "user-a",
          linkAccess: "NONE",
          myAccess: "OWNER",
          aisleOrder: null,
          createdAt: "2026-12-01T10:00:00",
          updatedAt: "2026-12-01T10:00:00",
          items: [],
        },
        LIST_ID,
      )?.title,
    ).toBe("Novi naziv");
  });

  it("never sends another account's changes", async () => {
    record();
    onlineManager.setOnline(false);
    await listChanges(newClient()).updateList(LIST_ID, { title: "Popis" });

    setCacheIdentity("user-b");
    onlineManager.setOnline(true);
    await sendQueuedChanges();

    expect(sent).toEqual([]);
    expect(await readQueuedChanges("user-a")).toHaveLength(1);
    expect(getQueuedChanges()).toEqual([]);
  });

  it("takes over the watch id the server kept, so a later removal hits that row", async () => {
    const keptId = "a1b2c3d4-0000-4000-8000-000000000001";
    record(({ method, body }) =>
      method === "PUT"
        ? HttpResponse.json({
            id: keptId,
            userId: "user-a",
            createdAt: "2026-12-01T10:00:00",
            updatedAt: null,
            ...(body as object),
          })
        : undefined,
    );
    onlineManager.setOnline(false);
    const queryClient = newClient();
    queryClient.setQueryData<WatchlistItemDto[]>(WATCHLIST_QUERY_KEYS.me, []);
    const changes = listChanges(queryClient);

    await changes.saveWatch({
      productApiId: "3850123456789",
      watchType: WatchType.percentage,
      thresholdValue: 10,
    });
    const [madeWatch] =
      queryClient.getQueryData<WatchlistItemDto[]>(WATCHLIST_QUERY_KEYS.me) ??
      [];
    await changes.removeWatch(madeWatch.id);

    onlineManager.setOnline(true);
    await sendQueuedChanges();

    expect(sent.map(({ method, path }) => `${method} ${path}`)).toEqual([
      `PUT /api/watchlist/${madeWatch.id}`,
      `DELETE /api/watchlist/${keptId}`,
    ]);
  });

  it("updates the original cached watch under the accepted ID without duplicating it", async () => {
    const { applyToWatchlist } = await import("./cache/apply-change");
    const { renameWatch } = await import("./watch-id-takeover");
    const watch = watchedItem("3850123456789").watchlistItems[0];
    const change = renameWatch(
      {
        kind: "watchPut",
        watchId: "local",
        data: {
          productApiId: "3850123456789",
          watchType: WatchType.percentage,
          thresholdValue: 10,
        },
      },
      "local",
      "kept",
    );
    const entry = {
      change,
      queuedAt: Date.now(),
    } as import("./queued-change").IQueuedChange;
    const updated = applyToWatchlist([{ ...watch, id: "local" }], entry);
    expect(updated).toHaveLength(1);
    expect(updated[0]).toMatchObject({ id: "kept", thresholdValue: 10 });
  });

  it("stores the server ID when a stale tab queues removal before the alias expires", async () => {
    const { rememberWatch } = await import("./sending/watch-aliases");
    const id = "a1b2c3d4-0000-4000-8000-000000000001";
    rememberWatch("user-a", "stale", id);
    onlineManager.setOnline(false);
    await listChanges(newClient()).removeWatch("stale");
    const [entry] = await readQueuedChanges("user-a");
    expect(entry.change).toMatchObject({
      kind: "watchDelete",
      watchId: id,
      deviceId: "stale",
    });
    const { applyToWatchlist } = await import("./cache/apply-change");
    const watch = watchedItem("3850123456789").watchlistItems[0];
    expect(
      applyToWatchlist(
        [
          { ...watch, id: "stale" },
          { ...watch, id },
        ],
        entry,
      ),
    ).toEqual([]);
  });

  it("never builds a list from a rename of one this device has not loaded", async () => {
    onlineManager.setOnline(false);
    const queryClient = newClient();

    await listChanges(queryClient).updateList(LIST_ID, { title: "Novo" });

    expect(
      queryClient.getQueryData(SHOPPING_LIST_QUERY_KEYS.byId(LIST_ID)),
    ).toBeUndefined();
  });

  it("shows a new aisle order at once, keeps it through a rename and shows a reset as the default", async () => {
    onlineManager.setOnline(false);
    const queryClient = newClient();
    seedList(queryClient);
    const changes = listChanges(queryClient);
    const cached = () =>
      queryClient.getQueryData<ShoppingListDto>(
        SHOPPING_LIST_QUERY_KEYS.byId(LIST_ID),
      )?.aisleOrder;

    await changes.patchList(LIST_ID, {
      aisleOrder: ["frozen", "bakery", "frozen"],
    });
    expect(cached()).toEqual(["frozen", "bakery"]);

    await changes.updateList(LIST_ID, { title: "Vikend" });
    expect(cached()).toEqual(["frozen", "bakery"]);

    await changes.patchList(LIST_ID, { aisleOrder: [] });
    expect(cached()).toBeNull();
    expect(
      queryClient.getQueryData<ShoppingListDto>(
        SHOPPING_LIST_QUERY_KEYS.byId(LIST_ID),
      )?.title,
    ).toBe("Vikend");
  });

  it("sends a reorder as a PATCH of the order alone, so it cannot bring back an older title", async () => {
    record();
    onlineManager.setOnline(false);
    await listChanges(newClient()).patchList(LIST_ID, {
      aisleOrder: ["frozen"],
    });

    onlineManager.setOnline(true);
    await sendQueuedChanges();

    expect(sent.map(({ method, path }) => `${method} ${path}`)).toEqual([
      `PATCH /api/shopping-lists/${LIST_ID}`,
    ]);
    expect(sent[0].body).toEqual({ aisleOrder: ["frozen"] });
  });

  it("shows a row again when the server refused its delete", async () => {
    record(() => problem(403));
    onlineManager.setOnline(false);
    await listChanges(newClient()).deleteList(LIST_ID);

    onlineManager.setOnline(true);
    await sendQueuedChanges();

    const serverList: ShoppingListDto = {
      id: LIST_ID,
      title: "Tuđi popis",
      ownerId: "user-z",
      linkAccess: null,
      myAccess: "EDIT",
      aisleOrder: null,
      createdAt: "2026-12-01T10:00:00",
      updatedAt: "2026-12-01T10:00:00",
      items: [],
    };
    expect(getQueuedChanges()).toMatchObject([{ status: "failed" }]);
    expect(withQueuedLists([serverList])).toEqual([serverList]);
  });

  it("drops a refused delete once told, so nothing keeps hiding the row", async () => {
    record(() => problem(403));
    const told = vi.fn();
    setOnRefused(told);
    onlineManager.setOnline(false);
    await listChanges(newClient()).deleteList(LIST_ID);

    onlineManager.setOnline(true);
    await sendQueuedChanges();

    expect(told).toHaveBeenCalledOnce();
    expect(getQueuedChanges()).toEqual([]);
    expect(await readQueuedChanges()).toEqual([]);
  });

  it("keeps a later save that can still create a refused new card or list", async () => {
    record(() => problem(422));
    onlineManager.setOnline(false);
    const queryClient = newClient();
    const changes = listChanges(queryClient);
    const created = await changes.createList({ title: "Prvi" });
    await changes.updateList(created.listId, { title: "Drugi" });

    await discardQueuedChange(queryClient, created.entry);

    expect(await readQueuedChanges()).toMatchObject([
      { change: { kind: "listPut", data: { title: "Drugi" } } },
    ]);
  });

  it("leaves a refused new list in place while a form waits on a later edit of it", async () => {
    record(() => problem(422));
    const told = vi.fn();
    setOnRefused(told);
    onlineManager.setOnline(false);
    const changes = listChanges(newClient());
    const created = await changes.createList({ title: "Prvi" });
    const edit = await changes.updateList(created.listId, { title: "Drugi" });
    const release = holdForForm([edit.id]);

    onlineManager.setOnline(true);
    await sendQueuedChanges();
    release();

    expect(told).not.toHaveBeenCalled();
    expect(await readQueuedChanges()).toHaveLength(2);
  });

  it("links a plain row to the product added onto it, as the server's old merge did", async () => {
    onlineManager.setOnline(false);
    const queryClient = newClient();
    seedList(queryClient);
    const changes = listChanges(queryClient);
    const plain = await changes.addItem(LIST_ID, {
      name: "Mlijeko",
      amount: 1,
      isChecked: false,
    });

    await changes.addItem(LIST_ID, {
      name: "mlijeko",
      ean: "3850123456789",
      brand: "Dukat",
      amount: 1,
      isChecked: false,
    });

    expect(getQueuedChanges().at(-1)?.change).toEqual({
      kind: "itemPatch",
      listId: LIST_ID,
      itemId: plain.itemId,
      data: {
        amount: 2,
        ean: "3850123456789",
        name: "mlijeko",
        brand: "Dukat",
      },
    });
  });

  it("keeps the order of changes when the clock is set back", async () => {
    record();
    onlineManager.setOnline(false);
    const changes = listChanges(newClient());
    // Today's clock: a fixed date would age past the queue's expiry and drop both changes.
    const now = Date.now();
    vi.useFakeTimers({ now });
    await changes.updateList(LIST_ID, { title: "Prvi" });
    vi.setSystemTime(now - 60_000);
    await changes.updateList(LIST_ID, { title: "Drugi" });
    vi.useRealTimers();

    onlineManager.setOnline(true);
    await sendQueuedChanges();

    expect(sent.map(({ body }) => body)).toEqual([
      { title: "Prvi" },
      { title: "Drugi" },
    ]);
  });

  it("keeps working in memory when the browser refuses its storage", async () => {
    record();
    browser.refusesStorage = true;
    onlineManager.setOnline(false);

    await listChanges(newClient()).updateList(LIST_ID, { title: "Popis" });
    onlineManager.setOnline(true);
    await sendQueuedChanges();

    expect(sent.map(({ method }) => method)).toEqual(["PUT"]);
    expect(disk.size).toBe(0);
  });

  it("keeps using its storage after one write fails, and still sends that change", async () => {
    record();
    browser.failedWrites = 1;
    onlineManager.setOnline(false);
    const changes = listChanges(newClient());

    await changes.updateList(LIST_ID, { title: "Popis" });
    await changes.updateList(LIST_ID, { title: "Tjedni popis" });

    expect(disk.size).toBe(1);

    onlineManager.setOnline(true);
    await sendQueuedChanges();

    expect(sent.map(({ method }) => method)).toEqual(["PUT", "PUT"]);
    expect(await readQueuedChanges()).toEqual([]);
  });

  it.each([1, 2])(
    "keeps a photo confirmation after %i failed card writes and a restart",
    async (failures) => {
      const { finishQueuedChange, readOutcome } = await import("./queue-store");
      onlineManager.setOnline(false);
      browser.failedWrites = failures;
      const submitId = crypto.randomUUID();
      const entry = await cardChanges(newClient()).saveCard({
        cardId: crypto.randomUUID(),
        isNew: true,
        submitId,
        data: {
          cardName: "Gift",
          cardType: "gift",
          storeName: "dm",
          codeValue: "123",
          codeType: "unknown",
          cardColor: "#3F51B5",
          expiresOn: null,
        },
      });
      await finishQueuedChange(entry, "sent");
      resetQueueStoreForTests();
      resetQueueStateForTests();
      expect(await readOutcome(submitId, entry.identity)).toBe("sent");
      localStorage.removeItem("pingai-queue-result:" + submitId);
    },
  );

  it.each([1, 2, 20])(
    "does not resend after a restart with %i failed receipt writes",
    async (failures) => {
      record();
      onlineManager.setOnline(false);
      await listChanges(newClient()).updateList(LIST_ID, { title: "Popis" });

      browser.failedUpdates = failures;
      onlineManager.setOnline(true);
      await sendQueuedChanges();
      resetQueueStoreForTests();
      resetQueueStateForTests();
      await sendQueuedChanges();

      expect(sent).toHaveLength(1);
      expect(await readQueuedChanges()).toEqual([]);
    },
  );

  it("keeps the result until an expired change is gone from disk", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    record();
    onlineManager.setOnline(false);
    await listChanges(newClient()).updateList(LIST_ID, { title: "Popis" });
    browser.failedUpdates = 20;
    onlineManager.setOnline(true);
    await sendQueuedChanges();
    vi.setSystemTime(Date.now() + 11 * 60 * 1000);
    browser.failedDeletes = 1;
    expect(await readQueuedChanges()).toEqual([]);
    expect(disk.size).toBe(1);
    resetQueueStoreForTests();
    resetQueueStateForTests();
    await sendQueuedChanges();
    expect(sent).toHaveLength(1);
    expect(disk.size).toBe(0);
    vi.useRealTimers();
  });

  it("keeps a refused change as not saved when marking it on disk failed", async () => {
    record(() => problem(422));
    onlineManager.setOnline(false);
    await listChanges(newClient()).updateList(LIST_ID, { title: "Popis" });

    browser.failedUpdates = 1;
    onlineManager.setOnline(true);
    await sendQueuedChanges();
    await sendQueuedChanges();

    expect(sent).toHaveLength(1);
    expect(await readQueuedChanges()).toMatchObject([{ status: "failed" }]);
  });

  it("deletes a sent change whose receipt failed once the queue is emptied", async () => {
    record();
    onlineManager.setOnline(false);
    await listChanges(newClient()).updateList(LIST_ID, { title: "Popis" });

    browser.failedUpdates = 1;
    onlineManager.setOnline(true);
    await sendQueuedChanges();
    expect(disk.size).toBe(1);

    await deleteQueueForIdentity("user-a");

    expect(disk.size).toBe(0);
  });
});
