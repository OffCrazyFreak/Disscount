import { createStore, del, entries, set } from "idb-keyval";

import { shoppingListDtoSchema } from "@/lib/api/schemas/lists/shopping-list";
import type { ShoppingListDto } from "@/lib/api/types";

// Owner decision 2026-12-07: the last 3 shared lists, kept 14 days after the last open, with no extra UI.
const MAX_LISTS = 3;
const DAY_MS = 24 * 60 * 60 * 1000;
const KEEP_AFTER_OPEN_MS = 14 * DAY_MS;
const KEEP_AT_MOST_MS = 30 * DAY_MS;

export interface IGuestList {
  list: ShoppingListDto;
  lastOpenedAt: number;
  firstSavedAt: number;
}

let store: ReturnType<typeof createStore> | undefined;

// Its own database, so neither the signed-out snapshot nor a sign-in purge decides how long a guest keeps a list.
function guestListStore() {
  store ??= createStore("pingai-guest-lists", "lists");
  return store;
}

// Lists saved before lists had an aisle order lack the field, which would fail the check below and delete them.
function withAisleOrder(entry: IGuestList): IGuestList {
  // Anything stored in another shape is left for the check below to drop.
  if (typeof entry?.list !== "object" || entry.list === null) return entry;

  return {
    ...entry,
    list: { ...entry.list, aisleOrder: entry.list.aisleOrder ?? null },
  };
}

function isKept(entry: IGuestList, now: number) {
  return (
    shoppingListDtoSchema.safeParse(entry.list).success &&
    now - entry.lastOpenedAt < KEEP_AFTER_OPEN_MS &&
    now - entry.firstSavedAt < KEEP_AT_MOST_MS
  );
}

/** The lists still kept, newest first; anything expired, outdated or past the third is deleted on the way. */
export async function readGuestLists(now = Date.now()): Promise<IGuestList[]> {
  // Storage that cannot be opened (private modes) only means nothing is kept offline.
  try {
    const saved = (await entries<string, IGuestList>(guestListStore()))
      .map(([id, entry]) => [id, withAisleOrder(entry)] as const)
      .sort(([, a], [, b]) => b.lastOpenedAt - a.lastOpenedAt);

    const kept = saved
      .filter(([, entry]) => isKept(entry, now))
      .slice(0, MAX_LISTS);
    const keptIds = new Set(kept.map(([id]) => id));
    const dropped = saved.filter(([id]) => !keptIds.has(id));

    await Promise.all(dropped.map(([id]) => del(id, guestListStore())));

    return kept.map(([, entry]) => entry);
  } catch {
    return [];
  }
}

export async function rememberGuestList(
  list: ShoppingListDto,
  now = Date.now(),
) {
  try {
    const previous = (await readGuestLists(now)).find(
      (entry) => entry.list.id === list.id,
    );

    await set(
      list.id,
      { list, lastOpenedAt: now, firstSavedAt: previous?.firstSavedAt ?? now },
      guestListStore(),
    );
    await readGuestLists(now);
  } catch {
    // Keeping a list offline is a convenience; a failed write changes nothing on screen.
  }
}

export async function forgetGuestList(id: string) {
  try {
    await del(id, guestListStore());
  } catch {
    // Nothing kept means nothing to forget.
  }
}
