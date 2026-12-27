import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import HeaderActions from "@/components/custom/header/components/header-actions";
import { renderWithProviders } from "@/test/render";

const account = vi.hoisted(() => ({
  accountUser: null as object | null,
  canShowAccountData: true,
  isInitializing: false,
  isSignedOut: false,
}));

// Offline: the session check failed for the account this device's saved data belongs to.
vi.mock("@/context/user-context", () => ({
  useUser: () => ({
    isAuthenticated: false,
    ...account,
  }),
}));
vi.mock("@/components/custom/user-menu/user-menu", () => ({
  default: () => <p>user menu</p>,
}));
vi.mock("@/components/custom/notifications/notifications-popover", () => ({
  default: () => null,
}));
vi.mock("@/components/custom/locale/language-switcher", () => ({
  default: () => null,
}));

describe("HeaderActions offline", () => {
  it("shows the account menu, not a login button, next to the account's saved data", () => {
    account.canShowAccountData = true;
    renderWithProviders(<HeaderActions />);

    expect(screen.getByText("user menu")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("offers the login once no account's data may be shown", () => {
    account.canShowAccountData = false;
    account.isSignedOut = true;
    renderWithProviders(<HeaderActions />);

    expect(screen.queryByText("user menu")).not.toBeInTheDocument();
    expect(screen.getByRole("button")).toBeInTheDocument();
  });
});

describe("HeaderActions while the session is checked", () => {
  it("shows the menu once the remembered account's saved profile is read", () => {
    Object.assign(account, {
      canShowAccountData: true,
      isInitializing: true,
      isSignedOut: false,
      accountUser: null,
    });
    const { rerender } = renderWithProviders(<HeaderActions />);
    expect(screen.queryByText("user menu")).not.toBeInTheDocument();

    account.accountUser = { id: "user-a" };
    rerender(<HeaderActions />);
    expect(screen.getByText("user menu")).toBeInTheDocument();
  });

  it("offers the login at once on a device that remembers nobody", () => {
    Object.assign(account, { canShowAccountData: false, isSignedOut: true });
    renderWithProviders(<HeaderActions />);

    expect(screen.getByRole("button")).toBeInTheDocument();
  });
});
