import { onlineManager } from "@tanstack/react-query";
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import SignOutUnsentDialog from "@/components/custom/offline/sign-out-unsent-dialog";
import { sendQueuedChanges } from "@/lib/offline/list-queue/queue-sender";
import { dismissSignOutQuestion } from "@/lib/offline/sync/sync-ui-store";
import { useGuardedSignOut } from "@/lib/offline/sync/use-guarded-sign-out";
import { renderWithProviders } from "@/test/render";

const unsent = vi.hoisted(() => ({ total: 0, sendable: 0 }));

vi.mock("@/lib/offline/sync/unsent-changes", () => ({
  countUnsentChanges: () => unsent.total,
  countSendableChanges: () => unsent.sendable,
}));
vi.mock("@/lib/offline/list-queue/queue-state", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/lib/offline/list-queue/queue-state")
  >()),
  refreshQueuedChanges: vi.fn(async () => undefined),
}));
vi.mock("@/lib/offline/list-queue/queue-sender", () => ({
  sendQueuedChanges: vi.fn(async () => undefined),
  bindListQueue: vi.fn(),
}));

const signOut = vi.fn(async () => undefined);

function SignOutButton() {
  const requestSignOut = useGuardedSignOut(signOut);
  return (
    <button type="button" onClick={() => void requestSignOut()}>
      Odjava
    </button>
  );
}

function renderMenuAndDialog() {
  renderWithProviders(
    <>
      <SignOutButton />
      <SignOutUnsentDialog />
    </>,
  );
}

beforeEach(() => {
  unsent.total = 0;
  unsent.sendable = 0;
  signOut.mockClear();
  vi.mocked(sendQueuedChanges).mockClear();
});

afterEach(() => {
  act(() => {
    dismissSignOutQuestion();
    onlineManager.setOnline(true);
  });
});

describe("signing out with unsent changes", () => {
  it("signs out at once when nothing waits", async () => {
    renderMenuAndDialog();

    await userEvent.click(screen.getByRole("button", { name: "Odjava" }));

    await waitFor(() => expect(signOut).toHaveBeenCalledOnce());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("asks first, and sends the changes before signing out", async () => {
    unsent.total = 3;
    renderMenuAndDialog();

    await userEvent.click(screen.getByRole("button", { name: "Odjava" }));
    expect(
      await screen.findByText("Imaš 3 nespremljene promjene"),
    ).toBeInTheDocument();
    expect(signOut).not.toHaveBeenCalled();

    unsent.sendable = 0;
    await userEvent.click(
      screen.getByRole("button", { name: "Prvo spremi, pa se odjavi" }),
    );

    expect(sendQueuedChanges).toHaveBeenCalledOnce();
    expect(signOut).toHaveBeenCalledOnce();
  });

  it("stays when some changes could not be sent", async () => {
    unsent.total = 2;
    unsent.sendable = 1;
    renderMenuAndDialog();

    await userEvent.click(screen.getByRole("button", { name: "Odjava" }));
    await userEvent.click(
      await screen.findByRole("button", { name: "Prvo spremi, pa se odjavi" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Neke promjene još nisu spremljene.",
    );
    expect(signOut).not.toHaveBeenCalled();
  });

  it("offers only discarding while offline", async () => {
    unsent.total = 1;
    act(() => onlineManager.setOnline(false));
    renderMenuAndDialog();

    await userEvent.click(screen.getByRole("button", { name: "Odjava" }));

    expect(
      await screen.findByRole("button", { name: "Prvo spremi, pa se odjavi" }),
    ).toBeDisabled();
    expect(
      screen.getByText("Spoji se na internet da ih spremiš."),
    ).toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("button", { name: "Odjavi se i odbaci promjene" }),
    );
    expect(signOut).toHaveBeenCalledOnce();
  });
});
