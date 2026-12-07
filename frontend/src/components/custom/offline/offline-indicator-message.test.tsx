import { QueryClient, onlineManager } from "@tanstack/react-query";
import { act, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import OfflineIndicator from "@/components/custom/offline/offline-indicator";
import { renderWithProviders } from "@/test/render";

const pending = vi.hoisted(() => ({ count: 0, queued: 0 }));

vi.mock("@tanstack/react-query", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-query")>()),
  useIsMutating: () => pending.count,
}));

vi.mock("@/lib/offline/list-queue/use-queued-changes", () => ({
  usePendingChangeCount: () => pending.queued,
}));

function clientWithSavedLists(savedAt: number) {
  const queryClient = new QueryClient();
  queryClient.setQueryData(["shoppingLists", "mine"], [], {
    updatedAt: savedAt,
  });
  return queryClient;
}

describe("OfflineIndicator", () => {
  afterEach(() => {
    vi.useRealTimers();
    pending.count = 0;
    pending.queued = 0;
    act(() => onlineManager.setOnline(true));
  });

  it("says when the saved data arrived", () => {
    vi.useFakeTimers({ now: new Date("2026-12-06T19:00:00Z") });
    onlineManager.setOnline(false);

    renderWithProviders(<OfflineIndicator />, {
      queryClient: clientWithSavedLists(Date.parse("2026-12-06T17:40:00Z")),
    });

    expect(screen.getByRole("status")).toHaveTextContent(
      "Izvan mreže: podaci spremljeni danas u 18:40.",
    );
  });

  it("turns today into yesterday at midnight while the bar stays up", () => {
    // 23:59:30 in Zagreb.
    vi.useFakeTimers({ now: new Date("2026-12-06T22:59:30Z") });
    onlineManager.setOnline(false);

    renderWithProviders(<OfflineIndicator />, {
      queryClient: clientWithSavedLists(Date.parse("2026-12-06T22:00:00Z")),
    });
    expect(screen.getByRole("status")).toHaveTextContent("danas u 23:00");

    act(() => vi.advanceTimersByTime(60_000));

    expect(screen.getByRole("status")).toHaveTextContent("jučer u 23:00");
  });

  it("puts waiting changes before the saved time", () => {
    pending.count = 2;
    onlineManager.setOnline(false);

    renderWithProviders(<OfflineIndicator />, {
      queryClient: clientWithSavedLists(Date.now()),
    });

    expect(screen.getByRole("status")).toHaveTextContent(
      "Izvan mreže: 2 promjene čekaju spremanje.",
    );
  });

  it("counts list changes waiting in the queue with the card writes", () => {
    pending.count = 1;
    pending.queued = 2;
    onlineManager.setOnline(false);

    renderWithProviders(<OfflineIndicator />);

    expect(screen.getByRole("status")).toHaveTextContent(
      "Izvan mreže: 3 promjene čekaju spremanje.",
    );
  });

  it("keeps the plain text when nothing is saved", () => {
    onlineManager.setOnline(false);

    renderWithProviders(<OfflineIndicator />);

    expect(screen.getByRole("status")).toHaveTextContent(
      "Izvan mreže: prikazujemo spremljene podatke.",
    );
  });
});
