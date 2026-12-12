import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { IQueuedChange } from "@/lib/offline/queue/queued-change";
import {
  useHasRefusedChange,
  useHasRefusedDelete,
  useListHasRefusedChange,
} from "@/lib/offline/queue/use-queued-changes";

const LIST_ID = "5b0e6c1a-7d2f-4e8a-9c3b-1f4d6a8e2c70";
const WAITING_ITEM = "0f3a9d52-6c1e-4b7a-8e2d-9a4c5b6d7e81";
const REFUSED_ITEM = "7c2e4a91-3b5d-4f6e-8a1c-2d9b0e3f5a67";

function itemTick(
  itemId: string,
  status: IQueuedChange["status"],
): IQueuedChange {
  return {
    id: itemId,
    identity: "user-a",
    lane: `list:${LIST_ID}`,
    order: itemId,
    queuedAt: 0,
    status,
    change: {
      kind: "itemPatch",
      listId: LIST_ID,
      itemId,
      data: { isChecked: true },
    },
  };
}

const queue = vi.hoisted(() => ({ entries: [] as IQueuedChange[] }));

vi.mock("@/lib/offline/queue/queue-state", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/offline/queue/queue-state")>()),
  getQueuedChanges: () => queue.entries,
  subscribeToQueue: () => () => undefined,
}));

describe("row chips", () => {
  it("stay hidden for a change that is only waiting", () => {
    queue.entries = [itemTick(WAITING_ITEM, "pending")];

    expect(
      renderHook(() => useHasRefusedChange(WAITING_ITEM)).result.current,
    ).toBe(false);
    expect(
      renderHook(() => useListHasRefusedChange(LIST_ID)).result.current,
    ).toBe(false);
  });

  it("show on the refused item and its list, never on a neighbour", () => {
    queue.entries = [
      itemTick(WAITING_ITEM, "pending"),
      itemTick(REFUSED_ITEM, "failed"),
    ];

    expect(
      renderHook(() => useHasRefusedChange(REFUSED_ITEM)).result.current,
    ).toBe(true);
    expect(
      renderHook(() => useHasRefusedChange(WAITING_ITEM)).result.current,
    ).toBe(false);
    expect(
      renderHook(() => useListHasRefusedChange(LIST_ID)).result.current,
    ).toBe(true);
  });
});

describe("faded rows", () => {
  it("fade only for a refused delete, not for a refused edit", () => {
    const refusedDelete: IQueuedChange = {
      ...itemTick(REFUSED_ITEM, "failed"),
      change: { kind: "cardDelete", cardId: REFUSED_ITEM },
    };
    queue.entries = [itemTick(WAITING_ITEM, "failed"), refusedDelete];

    expect(
      renderHook(() => useHasRefusedDelete(REFUSED_ITEM)).result.current,
    ).toBe(true);
    expect(
      renderHook(() => useHasRefusedDelete(WAITING_ITEM)).result.current,
    ).toBe(false);
  });
});
