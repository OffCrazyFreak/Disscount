import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import DashboardGuard from "@/app/[locale]/dashboard/components/dashboard-guard";
import { providers } from "@/test/render";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const account = vi.hoisted(() => ({
  user: null as object | null,
  accountUser: null as object | null,
  isLoading: false,
  hasUnverifiedAccount: true,
  recheckAccount: vi.fn(async () => {}),
}));

vi.mock("@/i18n/navigation", () => ({ useRouter: () => router }));
vi.mock("@/context/user-context", () => ({ useUser: () => account }));

function renderGuard() {
  render(<DashboardGuard>panel</DashboardGuard>, { wrapper: providers({}) });
}

describe("DashboardGuard", () => {
  beforeEach(() => {
    router.replace.mockClear();
    Object.assign(account, { accountUser: null, hasUnverifiedAccount: true });
  });

  it("offers another try when the profile did not load, and sends nobody away", () => {
    renderGuard();

    screen.getByRole("button", { name: "Pokušaj ponovno" }).click();

    expect(account.recheckAccount).toHaveBeenCalledOnce();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("still sends away an account that may not be here", () => {
    account.accountUser = { accountType: "USER" };
    renderGuard();

    expect(router.replace).toHaveBeenCalledWith("/");
  });
});
