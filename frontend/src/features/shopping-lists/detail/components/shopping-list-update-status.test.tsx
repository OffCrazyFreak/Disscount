import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import ShoppingListUpdateStatus from "@/features/shopping-lists/detail/components/shopping-list-update-status";
import type { ShoppingListDto } from "@/lib/api/types";
import type { IQueuedChange } from "@/lib/offline/queue/queued-change";
import { renderWithProviders } from "@/test/render";

const queue = vi.hoisted(() => ({
  changes: [] as IQueuedChange[],
  lastSent: undefined as number | undefined,
}));

vi.mock("@/lib/offline/queue/queue-state", () => ({
  getQueuedChanges: () => queue.changes,
  lastSentToLane: () => queue.lastSent,
  resetQueueStateForTests: () => undefined,
}));

const FIRST_FETCH = 1_000_000;
const NEXT_FETCH = FIRST_FETCH + 5_000;

function makeList(overrides: Partial<ShoppingListDto> = {}): ShoppingListDto {
  return {
    id: "5b0e6c1a-7d2f-4e8a-9c3b-1f4d6a8e2c70",
    title: "Tjedna kupnja",
    ownerId: null,
    linkAccess: null,
    myAccess: "SHOP",
    aisleOrder: null,
    updatedAt: "2026-11-01T10:00:00",
    createdAt: "2026-11-01T09:00:00",
    items: [],
    ...overrides,
  };
}

const changedList = makeList({ updatedAt: "2026-11-01T10:00:05" });

function statusElement(list: ShoppingListDto, fetchedAt: number) {
  return <ShoppingListUpdateStatus shoppingList={list} fetchedAt={fetchedAt} />;
}

function renderStatus(list: ShoppingListDto, locale?: "en") {
  return renderWithProviders(statusElement(list, FIRST_FETCH), { locale });
}

// A change this device sent at `sentAt`.
function sentWrite(sentAt: number) {
  queue.lastSent = sentAt;
}

// A change still waiting in the queue; settling it sends it at `sentAt`.
function pendingWrite(queuedAt: number) {
  queue.changes = [
    {
      id: "change-1",
      identity: "user",
      lane: `list:${makeList().id}`,
      order: "1",
      queuedAt,
      status: "pending",
      change: { kind: "listDelete", listId: makeList().id },
    },
  ];

  return (sentAt: number) => {
    queue.changes = [];
    queue.lastSent = sentAt;
  };
}

describe("ShoppingListUpdateStatus", () => {
  beforeEach(() => {
    queue.changes = [];
    queue.lastSent = undefined;
  });

  it("announces a change someone else made to a shared list", () => {
    const { rerender } = renderStatus(makeList());
    expect(screen.getByRole("status")).toBeEmptyDOMElement();

    rerender(statusElement(changedList, NEXT_FETCH));

    expect(screen.getByRole("status")).toHaveTextContent(
      "Netko je upravo promijenio popis.",
    );
  });

  it("speaks the page language", () => {
    const { rerender } = renderStatus(makeList(), "en");

    rerender(statusElement(changedList, NEXT_FETCH));

    expect(screen.getByRole("status")).toHaveTextContent(
      "Someone just changed this list.",
    );
  });

  it("stays quiet when the change came from your own write", () => {
    const { rerender } = renderStatus(makeList());

    sentWrite(FIRST_FETCH + 1_000);
    rerender(statusElement(changedList, NEXT_FETCH));

    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("stays quiet when your write was still in flight as the last version landed", () => {
    const settle = pendingWrite(FIRST_FETCH - 1_000);
    const { rerender } = renderStatus(makeList());

    settle(FIRST_FETCH + 2_000);
    rerender(statusElement(changedList, NEXT_FETCH));

    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("announces again once a refetch lands after your write settled", () => {
    const settle = pendingWrite(FIRST_FETCH - 1_000);
    const { rerender } = renderStatus(makeList());

    settle(FIRST_FETCH + 2_000);
    rerender(statusElement(makeList(), NEXT_FETCH));
    rerender(statusElement(changedList, NEXT_FETCH + 5_000));

    expect(screen.getByRole("status")).toHaveTextContent(
      "Netko je upravo promijenio popis.",
    );
  });

  it("still announces when your only write was submitted before the last fetch", () => {
    sentWrite(FIRST_FETCH - 1_000);
    const { rerender } = renderStatus(makeList());

    rerender(statusElement(changedList, NEXT_FETCH));

    expect(screen.getByRole("status")).toHaveTextContent(
      "Netko je upravo promijenio popis.",
    );
  });

  it("stays quiet when a cached list opened later refetches your own write", () => {
    sentWrite(FIRST_FETCH + 60_000);
    const { rerender } = renderStatus(makeList());

    rerender(statusElement(changedList, FIRST_FETCH + 90_000));

    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("stays quiet on a private list", () => {
    const privateList = makeList({ myAccess: "OWNER", linkAccess: "NONE" });
    const { rerender } = renderStatus(privateList);

    rerender(
      statusElement(
        { ...privateList, updatedAt: "2026-11-01T10:00:05" },
        NEXT_FETCH,
      ),
    );

    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });
});
