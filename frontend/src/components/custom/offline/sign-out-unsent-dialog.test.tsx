import { onlineManager } from "@tanstack/react-query";
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import SignOutUnsentDialog from "@/components/custom/offline/sign-out-unsent-dialog";
import { replayCardPhotoOutbox } from "@/lib/offline/card-photos/card-photo-outbox";
import { noteRefusalsTold } from "@/lib/offline/queue/sending/refusal-count";
import { sendQueuedChanges } from "@/lib/offline/queue/sending/queue-sender";
import { dismissSignOutQuestion } from "@/lib/offline/sync/sync-ui-store";
import { useGuardedSignOut } from "@/lib/offline/sync/use-guarded-sign-out";
import { setCacheIdentity } from "@/lib/offline/cache/cache-identity";
import { renderWithProviders } from "@/test/render";

const unsent = vi.hoisted(() => ({ total: 0 }));

vi.mock("@/lib/offline/sync/unsent-changes", () => ({
  countUnsentChanges: () => unsent.total,
  whenCardWritesLand: async () => undefined,
}));
vi.mock("@/lib/offline/queue/queue-state", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/offline/queue/queue-state")>()),
  refreshQueuedChanges: vi.fn(async () => undefined),
}));
vi.mock("@/lib/offline/card-photos/card-photo-outbox", () => ({
  replayCardPhotoOutbox: vi.fn(async () => undefined),
}));
vi.mock("@/lib/offline/queue/sending/queue-sender", () => ({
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
  signOut.mockClear();
  vi.mocked(sendQueuedChanges).mockClear();
  vi.mocked(replayCardPhotoOutbox).mockClear();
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

    let finishSending = () => {};
    vi.mocked(sendQueuedChanges).mockImplementationOnce(
      () => new Promise<void>((resolve) => (finishSending = resolve)),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Prvo spremi, pa se odjavi" }),
    );
    expect(sendQueuedChanges).toHaveBeenCalledOnce();
    expect(signOut).not.toHaveBeenCalled();

    // The sync sent everything.
    unsent.total = 0;
    await act(async () => finishSending());

    await waitFor(() => expect(signOut).toHaveBeenCalledOnce());
    expect(replayCardPhotoOutbox).toHaveBeenCalledOnce();
  });

  it("stays when some changes could not be sent or were refused", async () => {
    unsent.total = 2;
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

  it("stays when the send was refused something, even with nothing left", async () => {
    unsent.total = 1;
    renderMenuAndDialog();
    vi.mocked(sendQueuedChanges).mockImplementationOnce(async () => {
      noteRefusalsTold(1);
      unsent.total = 0;
    });

    await userEvent.click(screen.getByRole("button", { name: "Odjava" }));
    await userEvent.click(
      await screen.findByRole("button", { name: "Prvo spremi, pa se odjavi" }),
    );

    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(signOut).not.toHaveBeenCalled();
  });

  it("closes the question when another account takes over meanwhile", async () => {
    unsent.total = 1;
    setCacheIdentity("account-a");
    renderMenuAndDialog();
    await userEvent.click(screen.getByRole("button", { name: "Odjava" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();

    act(() => setCacheIdentity("account-b"));

    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(signOut).not.toHaveBeenCalled();
  });

  it("does not sign out an account that signed in while the changes were sending", async () => {
    unsent.total = 1;
    setCacheIdentity("account-a");
    let finishSending = () => {};
    vi.mocked(sendQueuedChanges).mockImplementationOnce(
      () => new Promise<void>((resolve) => (finishSending = resolve)),
    );
    renderMenuAndDialog();
    await userEvent.click(screen.getByRole("button", { name: "Odjava" }));
    await userEvent.click(
      await screen.findByRole("button", { name: "Prvo spremi, pa se odjavi" }),
    );

    act(() => setCacheIdentity("account-b"));
    unsent.total = 0;
    await act(async () => finishSending());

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
