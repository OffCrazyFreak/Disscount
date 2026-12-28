import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import SecurityTab from "@/components/custom/settings/tabs/security-tab";
import hr from "@/i18n/messages/hr";
import { renderWithProviders } from "@/test/render";

const security = vi.hoisted(() => ({ haveAccountsFailed: true }));

vi.mock("@/context/user-context", () => ({
  useUser: () => ({ user: { email: "a@example.com" } }),
}));
vi.mock("@/components/custom/settings/security/security-context", () => ({
  useSecurity: () => ({ ...security, reauth: {}, recovery: {} }),
}));
vi.mock(
  "@/components/custom/settings/security/components/credentials-form",
  () => ({ default: () => <p>password form</p> }),
);
vi.mock(
  "@/components/custom/settings/security/components/linked-accounts",
  () => ({ default: () => <p>linked accounts</p> }),
);
vi.mock(
  "@/components/custom/settings/security/components/account-actions",
  () => ({ default: () => null }),
);
vi.mock(
  "@/components/custom/settings/security/sessions/active-sessions",
  () => ({ default: () => null }),
);
vi.mock("@/components/custom/settings/security/reauth/reauth-dialog", () => ({
  default: () => null,
}));

describe("SecurityTab", () => {
  beforeEach(() => {
    security.haveAccountsFailed = true;
  });

  it("offers a retry, not a new password, when the sign-in methods did not load", () => {
    renderWithProviders(<SecurityTab />);

    expect(
      screen.getByText(hr.settings.security.linked.loadFailed),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: hr.common.loadFailed.retry }),
    ).toBeInTheDocument();
    expect(screen.queryByText("password form")).toBeNull();
    expect(screen.queryByText("linked accounts")).toBeNull();
  });

  it("shows the forms once they loaded", () => {
    security.haveAccountsFailed = false;
    renderWithProviders(<SecurityTab />);

    expect(screen.getByText("password form")).toBeInTheDocument();
    expect(screen.getByText("linked accounts")).toBeInTheDocument();
  });
});
