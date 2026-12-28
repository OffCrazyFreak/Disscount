import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import UserMenu from "@/components/custom/user-menu/user-menu";
import { storedUser } from "@/test/fixtures/stored-user";
import { renderWithProviders } from "@/test/render";

const account = vi.hoisted(() => ({
  accountUser: null as unknown,
  hasRememberedAccount: false,
  logout: vi.fn(async () => {}),
}));

vi.mock("@/context/user-context", () => ({ useUser: () => account }));

async function openLogout() {
  account.accountUser = storedUser;
  renderWithProviders(<UserMenu />);
  await userEvent.click(screen.getByRole("button"));

  return screen.getByRole("menuitem", { name: "Odjava" });
}

describe("signing out from the user menu", () => {
  beforeEach(() => vi.clearAllMocks());

  it("waits for the first check, which may find another account signed in", async () => {
    account.hasRememberedAccount = true;

    expect(await openLogout()).toHaveAttribute("aria-disabled", "true");
  });

  it("signs out once the account is known", async () => {
    account.hasRememberedAccount = false;

    await userEvent.click(await openLogout());

    await vi.waitFor(() => expect(account.logout).toHaveBeenCalledOnce());
  });
});
