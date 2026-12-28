import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import SidebarUser from "@/components/custom/sidebar/sidebar-user";
import { SidebarProvider } from "@/components/ui/sidebar";
import hr from "@/i18n/messages/hr";
import { renderWithProviders } from "@/test/render";

const account = vi.hoisted(() => ({ hasUnverifiedAccount: true }));

vi.mock("@/context/user-context", () => ({
  useUser: () => ({ accountUser: null, ...account }),
}));
vi.mock("@/components/custom/notifications/notifications-popover", () => ({
  default: () => null,
}));

function renderSidebarUser(hasUnverifiedAccount: boolean) {
  account.hasUnverifiedAccount = hasUnverifiedAccount;
  renderWithProviders(
    <SidebarProvider>
      <SidebarUser />
    </SidebarProvider>,
  );
}

describe("SidebarUser without a profile", () => {
  const menuName = new RegExp(hr.shell.userMenu.trigger);

  it("still offers the account menu when the profile did not load", () => {
    renderSidebarUser(true);

    expect(screen.getByRole("button", { name: menuName })).toBeInTheDocument();
  });

  it("offers none to a signed-out visitor", () => {
    renderSidebarUser(false);

    expect(screen.queryByRole("button", { name: menuName })).toBeNull();
  });
});
