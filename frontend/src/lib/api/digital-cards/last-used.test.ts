import { beforeEach, describe, expect, it, vi } from "vitest";

import { trackPurge } from "@/lib/offline/cache/purge-gate";

const db = new Map<string, unknown>();
let identity = "alice";

vi.mock("idb-keyval", () => ({
  createStore: () => "store",
  set: async (key: string, value: unknown) => void db.set(key, value),
  keys: async () => [...db.keys()],
  getMany: async (list: string[]) => list.map((key) => db.get(key)),
  delMany: async (list: string[]) => list.forEach((key) => db.delete(key)),
}));
vi.mock("@/lib/offline/card-photos/idb-transactions", () => ({
  deleteIf: async (
    key: string,
    _store: unknown,
    matches: (v: unknown) => boolean,
  ) => {
    if (matches(db.get(key))) db.delete(key);
  },
}));
vi.mock("@/lib/offline/cache/cache-identity", () => ({
  getCacheIdentity: () => identity,
}));
// Offline by default, so a flush keeps the use queued and the tests can read it back.
const postCardsUsed = vi.fn(async (_uses: unknown): Promise<void> => {
  throw new Error("offline");
});
vi.mock("@/lib/api/digital-cards/queries", () => ({
  postCardsUsed: (uses: unknown) => postCardsUsed(uses),
}));

const { recordCardUsed } = await import("@/lib/api/digital-cards/last-used");

function startPurge() {
  let release = () => undefined as void;
  trackPurge(new Promise<void>((resolve) => (release = resolve)));
  return release;
}

async function settle() {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe("recordCardUsed", () => {
  beforeEach(() => {
    db.clear();
    identity = "alice";
    // Only checked for presence: without it the queue is skipped as unsupported.
    vi.stubGlobal("indexedDB", {});
  });

  // Each use waits on an earlier purge, the window a fast re-login leaves open.
  it("drops a use recorded before a purge of the same account", async () => {
    const releaseEarlier = startPurge();
    recordCardUsed("card");
    const releaseLater = startPurge();

    releaseEarlier();
    releaseLater();
    await settle();

    expect([...db.keys()]).toEqual([]);
  });

  it("drops a use whose account signed out while it waited on the purge", async () => {
    const releaseEarlier = startPurge();
    recordCardUsed("card");
    const releaseLater = startPurge();
    identity = "anon";

    releaseEarlier();
    releaseLater();
    await settle();

    expect([...db.keys()]).toEqual([]);
  });

  it("queues a use recorded after the purge started once it settles", async () => {
    const release = startPurge();
    recordCardUsed("card");

    release();

    await vi.waitFor(() => expect([...db.keys()]).toEqual(["alice:card"]));
  });

  // A fresh module, because only the first use of a session flushes at once.
  it("drops a use queued more than a week ago instead of sending it", async () => {
    vi.resetModules();
    const fresh = await import("@/lib/api/digital-cards/last-used");
    postCardsUsed.mockResolvedValue(undefined);
    db.set("alice:old", {
      id: "old",
      usedAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString(),
    });

    fresh.recordCardUsed("new");

    await vi.waitFor(() => expect(postCardsUsed).toHaveBeenCalled());
    const [sent] = postCardsUsed.mock.calls[0] as [{ id: string }[]];
    expect(sent.map(({ id }) => id)).toEqual(["new"]);
    await vi.waitFor(() => expect([...db.keys()]).toEqual([]));
  });
});
