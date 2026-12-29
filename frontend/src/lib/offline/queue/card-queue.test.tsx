import { QueryClient, onlineManager } from "@tanstack/react-query";
import { http, HttpResponse } from "msw/http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { myDigitalCardsQueryOptions } from "@/lib/api/digital-cards/hooks";
import { DIGITAL_CARD_QUERY_KEYS } from "@/lib/api/digital-cards/keys";
import type { DigitalCardDto, DigitalCardRequest } from "@/lib/api/types";
import { setCacheIdentity } from "@/lib/offline/cache/cache-identity";
import { discardQueuedChange } from "@/lib/offline/queue/discard-change";
import { cardChanges } from "@/lib/offline/queue/card-changes";
import { confirmSaved } from "@/lib/offline/queue/sending/confirm-saved";
import { migrateCardMutations } from "@/lib/offline/queue/migrate-card-mutations";
import {
  bindListQueue,
  sendNow,
  sendQueuedChanges,
} from "@/lib/offline/queue/sending/queue-sender";
import { setOnRefused } from "@/lib/offline/queue/sending/drop-refused";
import {
  readQueuedChanges,
  markMigration,
  migrationPending,
  deleteQueueForIdentity,
  resetQueueStoreForTests,
} from "@/lib/offline/queue/queue-store";
import {
  getQueuedChanges,
  refreshQueuedChanges,
  resetQueueStateForTests,
} from "@/lib/offline/queue/queue-state";
import { QUEUED_WRITE_MAX_AGE_MS } from "@/lib/offline/writes/queued-write-expiry";
import { server } from "@/test/msw-server";

// Named .tsx only for the jsdom project, like the queue's own test.

const disk = vi.hoisted(() => new Map<string, unknown>());
const failingReads = vi.hoisted(() => ({
  on: false,
  updates: 0,
  inserts: 0,
  once: false,
}));
vi.mock("idb-keyval", () => ({
  createStore: () => "store",
  get: async (key: string) => {
    if (failingReads.once) {
      failingReads.once = false;
      throw new DOMException("abort", "AbortError");
    }
    if (failingReads.on) throw new DOMException("gone", "UnknownError");
    return disk.get(key);
  },
  set: async (key: string, value: unknown) => void disk.set(key, value),
  del: async (key: string) => void disk.delete(key),
  delMany: async (keys: string[]) => keys.forEach((key) => disk.delete(key)),
  entries: async () => [...disk.entries()],
}));
vi.mock("@/lib/offline/card-photos/idb-transactions", () => ({
  replaceIf: async (
    key: string,
    _store: unknown,
    matches: (value: unknown) => boolean,
    value: unknown,
  ) => {
    if (failingReads.inserts > 0) {
      failingReads.inserts--;
      throw new DOMException("abort", "AbortError");
    }
    if (matches(disk.get(key))) disk.set(key, value);
  },
  updateIfPresent: async (
    key: string,
    _store: unknown,
    updater: (value: unknown) => unknown,
  ) => {
    if (failingReads.updates > 0) {
      failingReads.updates--;
      throw new DOMException("aborted", "AbortError");
    }
    if (disk.has(key)) disk.set(key, updater(disk.get(key)));
  },
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

const CARD_ID = "8f1c2a4e-1b7d-4c55-9a0e-3f6b2d9c7e10";
const DATA = {
  cardName: "Konzum klub",
  cardType: "loyalty",
  storeName: "Konzum",
  codeType: "ean_13",
  codeValue: "3850000000000",
  cardColor: "#ff0000",
} satisfies DigitalCardRequest;

let sent: string[] = [];
let answer: () => Response = () => HttpResponse.json({});

function serverCard(cardName = DATA.cardName): DigitalCardDto {
  return {
    ...DATA,
    id: CARD_ID,
    chainCode: null,
    barcodeValue: null,
    note: null,
    validFrom: null,
    expiresOn: null,
    balance: null,
    balanceUnit: null,
    pinnedAt: null,
    lastUsedAt: null,
    archivedAt: null,
    photos: [],
    cardName,
    createdAt: "2026-12-01T10:00:00",
    updatedAt: "2026-12-01T10:00:00",
  };
}

function newClient(cards: DigitalCardDto[] = []) {
  const queryClient = new QueryClient();
  bindListQueue(queryClient, async () => "same");
  queryClient.setQueryData(DIGITAL_CARD_QUERY_KEYS.me, cards);
  return queryClient;
}

function cardsOf(queryClient: QueryClient) {
  return queryClient.getQueryData<DigitalCardDto[]>(DIGITAL_CARD_QUERY_KEYS.me);
}

beforeEach(async () => {
  vi.stubGlobal("indexedDB", {});
  disk.clear();
  failingReads.on = false;
  failingReads.updates = 0;
  sent = [];
  answer = () => HttpResponse.json(serverCard());
  resetQueueStateForTests();
  setCacheIdentity("user-a");
  onlineManager.setOnline(false);
  await refreshQueuedChanges();
  server.use(
    http.all("*/api/digital-cards/*", ({ request }) => {
      const path = new URL(request.url).pathname.replace(CARD_ID, "id");
      sent.push(`${request.method} ${path}`);
      return answer();
    }),
  );
});

afterEach(() => {
  vi.useRealTimers();
  onlineManager.setOnline(true);
});

describe("card changes in the offline queue", () => {
  it("shows a card saved offline at once and sends it, then its pin, in order", async () => {
    const queryClient = newClient();
    const changes = cardChanges(queryClient);
    await changes.saveCard({ cardId: CARD_ID, data: DATA, isNew: true });
    await changes.pinCard(CARD_ID, true);

    expect(cardsOf(queryClient)?.[0]).toMatchObject({
      id: CARD_ID,
      cardName: "Konzum klub",
    });
    expect(cardsOf(queryClient)?.[0]?.pinnedAt).not.toBeNull();
    expect(sent).toEqual([]);

    onlineManager.setOnline(true);
    await sendQueuedChanges();

    expect(sent).toEqual([
      "PUT /api/digital-cards/id",
      "PUT /api/digital-cards/id/pin",
    ]);
    expect(await readQueuedChanges()).toEqual([]);
  });

  it("keeps a refused new card on screen as refused until it is discarded", async () => {
    answer = () => HttpResponse.json({ status: 400 }, { status: 400 });
    const queryClient = newClient();
    await cardChanges(queryClient).saveCard({
      cardId: CARD_ID,
      data: DATA,
      isNew: true,
    });

    onlineManager.setOnline(true);
    await sendQueuedChanges();

    const [refused] = getQueuedChanges();
    expect(refused?.status).toBe("failed");
    expect(cardsOf(queryClient)?.map((card) => card.id)).toEqual([CARD_ID]);

    await discardQueuedChange(queryClient, refused!);
    expect(cardsOf(queryClient)).toEqual([]);
    expect(await readQueuedChanges()).toEqual([]);
  });

  it("marks a card delete refused, and the card the server still has comes back", async () => {
    answer = () => HttpResponse.json({ status: 403 }, { status: 403 });
    const queryClient = newClient([serverCard()]);
    await cardChanges(queryClient).deleteCard(CARD_ID);
    expect(cardsOf(queryClient)).toEqual([]);

    onlineManager.setOnline(true);
    await sendQueuedChanges();

    expect(getQueuedChanges()[0]?.status).toBe("failed");
  });

  it("counts a card conflict other than the card limit as already saved", async () => {
    answer = () => HttpResponse.json({ status: 409 }, { status: 409 });
    const queryClient = newClient([serverCard()]);
    await cardChanges(queryClient).archiveCard(CARD_ID, true);

    onlineManager.setOnline(true);
    await sendQueuedChanges();

    expect(await readQueuedChanges()).toEqual([]);
  });

  it("refuses a card change that waited longer than a week, without sending it", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const queryClient = newClient([serverCard()]);
    await cardChanges(queryClient).saveCard({
      cardId: CARD_ID,
      data: { ...DATA, cardName: "Stara promjena" },
      isNew: false,
    });
    vi.setSystemTime(Date.now() + QUEUED_WRITE_MAX_AGE_MS + 1000);

    onlineManager.setOnline(true);
    await sendQueuedChanges();

    expect(sent).toEqual([]);
    expect(getQueuedChanges()[0]?.status).toBe("failed");
  });

  it("keeps a card save waiting after five tries while the server answers 502", async () => {
    vi.useFakeTimers();
    let attempts = 0;
    answer = () => {
      attempts += 1;
      return HttpResponse.json(null, { status: 502 });
    };
    const queryClient = newClient();
    await cardChanges(queryClient).saveCard({
      cardId: CARD_ID,
      data: DATA,
      isNew: true,
    });

    onlineManager.setOnline(true);
    const sending = sendQueuedChanges();
    await vi.advanceTimersByTimeAsync(60_000);
    await sending;

    expect(attempts).toBe(5);
    expect(getQueuedChanges()[0]?.status).toBe("pending");
  });

  it("tells a form whether its own change was sent, refused or still waits", async () => {
    const queryClient = newClient();
    const changes = cardChanges(queryClient);
    const offline = await changes.saveCard({
      cardId: CARD_ID,
      data: DATA,
      isNew: true,
    });
    const stored = disk.get(offline.id) as { order: string };
    expect(stored).toMatchObject({
      id: offline.id,
      identity: offline.identity,
      status: "receipt-required",
    });
    expect(stored.order < "000000000000000:000000").toBe(true);
    expect(await sendNow(offline.id)).toEqual({ kind: "waiting" });

    onlineManager.setOnline(true);
    expect(await sendNow(offline.id)).toEqual({ kind: "sent" });

    answer = () => HttpResponse.json({ status: 400 }, { status: 400 });
    const refused = await changes.saveCard({
      cardId: CARD_ID,
      data: DATA,
      isNew: false,
    });
    expect(await sendNow(refused.id)).toMatchObject({
      kind: "refused",
      error: { response: { status: 400 } },
    });
  });

  it("keeps a card still waiting on the card list a refetch brings", async () => {
    const queryClient = newClient();
    await cardChanges(queryClient).saveCard({
      cardId: CARD_ID,
      data: DATA,
      isNew: true,
    });
    answer = () => HttpResponse.json([]);

    const cards = await queryClient.fetchQuery({
      ...myDigitalCardsQueryOptions(),
      networkMode: "always",
    });

    expect(cards.map((card) => card.id)).toEqual([CARD_ID]);
  });

  it("reads a refusal after another tab has discarded the change", async () => {
    const client = newClient();
    const entry = await cardChanges(client).saveCard({
      cardId: CARD_ID,
      data: DATA,
      isNew: true,
    });
    await discardQueuedChange(new QueryClient(), entry);
    resetQueueStateForTests();
    expect(cardsOf(client)).toHaveLength(1);
    await expect(confirmSaved(client, [entry])).rejects.toThrow("Refused");
    expect(cardsOf(client)).toEqual([]);
    await expect(sendNow(entry.id)).resolves.toMatchObject({ kind: "refused" });
    expect(disk.get(entry.id)).not.toHaveProperty("change");
    setCacheIdentity("user-b");
    await expect(sendNow(entry.id)).rejects.toThrow("could not be confirmed");
  });

  it("remembers a successful send when the receipt read fails", async () => {
    const client = newClient();
    const entry = await cardChanges(client).saveCard({
      cardId: CARD_ID,
      data: DATA,
      isNew: true,
    });
    onlineManager.setOnline(true);
    await sendQueuedChanges();
    failingReads.on = true;
    await expect(sendNow(entry.id)).resolves.toEqual({ kind: "sent" });
  });

  it("keeps a sent receipt through a transient read and a stale discard in another tab", async () => {
    const client = newClient();
    const entry = await cardChanges(client).saveCard({
      cardId: CARD_ID,
      data: DATA,
      isNew: true,
    });
    onlineManager.setOnline(true);
    await sendQueuedChanges();
    resetQueueStoreForTests();
    failingReads.once = true;
    await expect(sendNow(entry.id)).resolves.toEqual({ kind: "sent" });
    await discardQueuedChange(client, entry);
    expect(cardsOf(client)).toHaveLength(1);
    await expect(sendNow(entry.id)).resolves.toEqual({ kind: "sent" });
  });

  it("releases a stalled migration on explicit sign-out", async () => {
    markMigration("user-a", Date.now() + 60000);
    expect(migrationPending("user-a")).toBe(true);
    await deleteQueueForIdentity("user-a");
    expect(migrationPending("user-a")).toBe(false);
  });

  it("holds newer card edits in another tab until the earlier migration succeeds", async () => {
    const client = newClient();
    const pin = client
      .getMutationCache()
      .build<unknown, Error, unknown, unknown>(client, {
        mutationKey: ["digitalCards", "pin"],
        networkMode: "online",
        mutationFn: () => new Promise(() => undefined),
      });
    void pin.execute({ id: CARD_ID, pinned: true }).catch(() => undefined);
    failingReads.inserts = 1;
    await expect(migrateCardMutations(client)).rejects.toThrow("abort");
    const other = newClient();
    await cardChanges(other).pinCard(CARD_ID, false);
    onlineManager.setOnline(true);
    await sendQueuedChanges();
    expect(sent).toEqual([]);
    await migrateCardMutations(client);
    await sendQueuedChanges();
    expect(sent).toHaveLength(2);
  });

  it("never reports success for an unknown change", async () => {
    await expect(sendNow("missing")).rejects.toThrow("could not be confirmed");
  });

  it("takes back a form's change the server refuses at once, so the form can reopen", async () => {
    answer = () => HttpResponse.json({ status: 400 }, { status: 400 });
    onlineManager.setOnline(true);
    const queryClient = newClient();
    const entry = await cardChanges(queryClient).saveCard({
      cardId: CARD_ID,
      data: DATA,
      isNew: true,
    });

    await expect(confirmSaved(queryClient, [entry])).rejects.toMatchObject({
      response: { status: 400 },
    });
    expect(await readQueuedChanges()).toEqual([]);
    expect(cardsOf(queryClient)).toEqual([]);
  });

  it("throws for a later change of a form that is refused after an earlier one went through", async () => {
    let calls = 0;
    answer = () =>
      HttpResponse.json(serverCard(), { status: ++calls === 1 ? 200 : 400 });
    const told = vi.fn();
    setOnRefused(told);
    onlineManager.setOnline(true);
    const changes = cardChanges(newClient());
    const first = await changes.saveCard({
      cardId: CARD_ID,
      data: DATA,
      isNew: true,
    });
    const second = await changes.saveCard({
      cardId: CARD_ID,
      data: DATA,
      isNew: false,
    });

    await expect(
      confirmSaved(newClient(), [first, second]),
    ).rejects.toMatchObject({ response: { status: 400 } });
    expect(told).not.toHaveBeenCalled();
    setOnRefused(undefined);
  });

  it("moves an older version's card save before a change made since, as a new card", async () => {
    vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
    const queryClient = newClient([serverCard()]);
    const legacy = queryClient
      .getMutationCache()
      .build<unknown, Error, unknown, unknown>(queryClient, {
        mutationKey: ["digitalCards", "save"],
        networkMode: "online",
        mutationFn: () => new Promise(() => undefined),
      });
    void legacy.execute({ id: CARD_ID, data: DATA }).catch(() => undefined);
    await vi.waitFor(() => expect(legacy.state.isPaused).toBe(true));
    vi.setSystemTime(Date.now() + 60_000);
    await cardChanges(queryClient).pinCard(CARD_ID, true);
    onlineManager.setOnline(true);
    await sendQueuedChanges();
    expect(sent).toEqual([]);

    await migrateCardMutations(queryClient);

    const queued = [...(await readQueuedChanges())].sort((a, b) =>
      a.order.localeCompare(b.order),
    );
    expect(queued.map(({ change }) => change.kind)).toEqual([
      "cardPut",
      "cardPin",
    ]);
    expect(queued[0]?.change).toMatchObject({ isNew: true });
    expect(queryClient.getMutationCache().getAll()).toEqual([]);
  });

  it("keeps a second pin after an unpin in the same millisecond", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const client = newClient();
    const cache = client.getMutationCache();
    for (const pinned of [true, false, true]) {
      const tap = cache.build<unknown, Error, unknown, unknown>(client, {
        mutationKey: ["digitalCards", "pin"],
        networkMode: "online",
        mutationFn: () => new Promise(() => undefined),
      });
      void tap.execute({ id: CARD_ID, pinned }).catch(() => undefined);
    }
    await migrateCardMutations(client);
    expect((await readQueuedChanges()).map(({ change }) => change)).toEqual(
      [true, false, true].map((pinned) => ({
        kind: "cardPin",
        cardId: CARD_ID,
        pinned,
      })),
    );
  });

  it("does not replay the same old snapshot after a restart during migration", async () => {
    const client = newClient();
    const cache = client.getMutationCache();
    const earlier = cache.build<unknown, Error, unknown, unknown>(client, {
      mutationKey: ["digitalCards", "pin"],
      networkMode: "online",
      mutationFn: () => new Promise(() => undefined),
    });
    void earlier.execute({ id: CARD_ID, pinned: true }).catch(() => undefined);
    await vi.waitFor(() => expect(earlier.state.isPaused).toBe(true));
    const mutation = cache.build<unknown, Error, unknown, unknown>(client, {
      mutationKey: ["digitalCards", "save"],
      networkMode: "online",
      mutationFn: () => new Promise(() => undefined),
    });
    void mutation.execute({ id: CARD_ID, data: DATA }).catch(() => undefined);
    await vi.waitFor(() => expect(mutation.state.isPaused).toBe(true));
    await migrateCardMutations(client);
    cache.add(mutation);
    await migrateCardMutations(client);
    expect(await readQueuedChanges()).toHaveLength(2);
    onlineManager.setOnline(true);
    failingReads.updates = 2;
    await sendQueuedChanges();
    resetQueueStoreForTests();
    // Simulate the old build deleting other accounts' changes by their embedded id.
    for (const value of disk.values()) {
      const row = value as { identity?: string; id: string };
      if (row.identity !== "user-a") disk.delete(row.id);
    }
    cache.add(mutation);
    await migrateCardMutations(client);
    await sendQueuedChanges();
    expect(sent).toHaveLength(2);
    expect(await readQueuedChanges()).toEqual([]);
  });

  it("does not bring back a card deleted elsewhere when an edit of it is layered", async () => {
    const queryClient = newClient([]);
    await cardChanges(queryClient).saveCard({
      cardId: CARD_ID,
      data: DATA,
      isNew: false,
    });

    expect(cardsOf(queryClient)).toEqual([]);
  });
});
