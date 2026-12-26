import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ShoppingListDto } from "@/lib/api/types";

const db = new Map<string, unknown>();

vi.mock("idb-keyval", () => ({
  createStore: () => "store",
  set: async (key: string, value: unknown) => void db.set(key, value),
  del: async (key: string) => void db.delete(key),
  entries: async () => [...db.entries()],
}));

const { forgetGuestList, readGuestLists, rememberGuestList } =
  await import("@/lib/offline/guest-lists/guest-list-store");

const DAY = 24 * 60 * 60 * 1000;
const START = Date.UTC(2026, 11, 7);

function list(id: string): ShoppingListDto {
  return {
    id,
    title: id,
    ownerId: null,
    linkAccess: null,
    myAccess: "VIEW",
    aisleOrder: null,
    updatedAt: "2026-11-01T10:00:00",
    createdAt: "2026-11-01T09:00:00",
    items: [],
  };
}

async function ids(now: number) {
  return (await readGuestLists(now)).map((entry) => entry.list.id);
}

beforeEach(() => {
  db.clear();
  vi.stubGlobal("indexedDB", {});
});

afterEach(() => vi.unstubAllGlobals());

describe("guest list store", () => {
  it("keeps the last three lists opened, newest first", async () => {
    for (const [offset, id] of ["a", "b", "c", "d"].entries()) {
      await rememberGuestList(list(id), START + offset);
    }

    expect(await ids(START + 10)).toEqual(["d", "c", "b"]);
    expect(db.has("a")).toBe(false);
  });

  it("lets a list go 14 days after it was last opened", async () => {
    await rememberGuestList(list("a"), START);

    expect(await ids(START + 13 * DAY)).toEqual(["a"]);
    expect(await ids(START + 14 * DAY)).toEqual([]);
  });

  it("lets a list go after 30 days however often it was opened", async () => {
    await rememberGuestList(list("a"), START);
    await rememberGuestList(list("a"), START + 10 * DAY);
    await rememberGuestList(list("a"), START + 20 * DAY);

    expect(await ids(START + 29 * DAY)).toEqual(["a"]);
    expect(await ids(START + 30 * DAY)).toEqual([]);
  });

  it("drops a list saved in a shape this version cannot read", async () => {
    db.set("old", {
      list: { id: "old" },
      lastOpenedAt: START,
      firstSavedAt: START,
    });

    expect(await ids(START)).toEqual([]);
    expect(db.has("old")).toBe(false);
  });

  it("keeps a list saved before lists had an aisle order, as the default order", async () => {
    const { aisleOrder: _absent, ...older } = list("older");
    db.set("older", { list: older, lastOpenedAt: START, firstSavedAt: START });

    const [kept] = await readGuestLists(START);

    expect(kept.list.id).toBe("older");
    expect(kept.list.aisleOrder).toBeNull();
  });

  it("forgets a list on request", async () => {
    await rememberGuestList(list("a"), START);
    await forgetGuestList("a");

    expect(await ids(START)).toEqual([]);
  });
});
