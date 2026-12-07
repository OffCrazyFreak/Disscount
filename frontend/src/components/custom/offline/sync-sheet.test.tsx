import { QueryClient } from "@tanstack/react-query";
import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import QueuedChangeChip from "@/components/custom/offline/queued-change-chip";
import SyncSheet from "@/components/custom/offline/sync-sheet";
import { SHOPPING_LIST_QUERY_KEYS } from "@/lib/api/shopping-lists/keys";
import { discardQueuedChange } from "@/lib/offline/list-queue/discard-change";
import type { IQueuedChange } from "@/lib/offline/list-queue/queued-change";
import {
  closeSyncSheet,
  getSyncUi,
  openSyncSheet,
} from "@/lib/offline/sync/sync-ui-store";
import { renderWithProviders } from "@/test/render";

const LIST_ID = "5b0e6c1a-7d2f-4e8a-9c3b-1f4d6a8e2c70";
const ITEM_ID = "0f3a9d52-6c1e-4b7a-8e2d-9a4c5b6d7e81";

function entry(
  id: string,
  change: IQueuedChange["change"],
  status: IQueuedChange["status"] = "pending",
): IQueuedChange {
  return {
    id,
    identity: "user-a",
    lane: `list:${LIST_ID}`,
    order: id,
    queuedAt: 0,
    status,
    change,
  };
}

const QUEUE: IQueuedChange[] = [
  entry("1", {
    kind: "itemPut",
    listId: LIST_ID,
    itemId: "new-item",
    data: { name: "Jaja", amount: 10, isChecked: false },
  }),
  entry("2", {
    kind: "itemPatch",
    listId: LIST_ID,
    itemId: ITEM_ID,
    data: { isChecked: true },
  }),
  entry(
    "3",
    {
      kind: "itemPut",
      listId: LIST_ID,
      itemId: "other",
      data: { name: "Sir", amount: 1, isChecked: false },
    },
    "failed",
  ),
];

let currentQueue = QUEUE;

vi.mock("@/lib/offline/list-queue/use-queued-changes", () => ({
  useQueuedChanges: () => currentQueue,
}));
vi.mock("@/lib/offline/list-queue/discard-change", () => ({
  discardQueuedChange: vi.fn(async () => undefined),
}));

function clientWithList() {
  const queryClient = new QueryClient();
  queryClient.setQueryData(SHOPPING_LIST_QUERY_KEYS.byId(LIST_ID), {
    id: LIST_ID,
    title: "Tjedna kupnja",
    items: [{ id: ITEM_ID, name: "Mlijeko" }],
  });
  return queryClient;
}

afterEach(() => {
  currentQueue = QUEUE;
  act(() => closeSyncSheet());
});

describe("the sync sheet", () => {
  it("opens from a refused chip and lists only the refused changes", async () => {
    renderWithProviders(
      <>
        <QueuedChangeChip isRefused />
        <SyncSheet />
      </>,
      { queryClient: clientWithList() },
    );

    await userEvent.click(
      screen.getByRole("button", { name: "Nije spremljeno" }),
    );

    const sheet = await screen.findByRole("dialog");
    expect(
      within(sheet).getByText("Promjene na ovom uređaju"),
    ).toBeInTheDocument();
    expect(within(sheet).getByText("Dodano: Sir (1)")).toBeInTheDocument();
    expect(
      within(sheet).getByText("Tjedna kupnja · nije spremljeno"),
    ).toBeInTheDocument();
    expect(
      within(sheet).queryByText("Dodano: Jaja (10)"),
    ).not.toBeInTheDocument();
    expect(
      within(sheet).queryByText("Označeno: Mlijeko"),
    ).not.toBeInTheDocument();
  });

  it("discards the refused change", async () => {
    renderWithProviders(
      <>
        <QueuedChangeChip isRefused />
        <SyncSheet />
      </>,
      { queryClient: clientWithList() },
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Nije spremljeno" }),
    );

    await userEvent.click(
      await screen.findByRole("button", { name: "Odbaci promjenu" }),
    );

    expect(discardQueuedChange).toHaveBeenCalledWith(
      expect.any(QueryClient),
      QUEUE[2],
    );
  });

  it("closes once no refused change is left, though others still wait", () => {
    currentQueue = QUEUE.filter((entry) => entry.status !== "failed");
    renderWithProviders(<SyncSheet />, { queryClient: clientWithList() });

    act(() => openSyncSheet());

    expect(getSyncUi().isSheetOpen).toBe(false);
  });
});
