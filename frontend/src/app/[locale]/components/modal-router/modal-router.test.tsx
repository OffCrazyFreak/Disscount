import { act, fireEvent, screen } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithProviders } from "@/test/render";
import ModalRouter from "@/app/[locale]/components/modal-router/modal-router";

const { session } = vi.hoisted(() => ({
  session: {
    user: { id: "account-a" } as { id: string } | null,
    saved: null as { id: string } | null,
    hasRememberedAccount: false,
  },
}));

vi.mock("@/context/user-context", () => ({
  useUser: () => ({
    user: session.user,
    accountUser: session.user ?? session.saved,
    isAuthenticated: !!session.user,
    canShowAccountData: true,
    hasRememberedAccount: session.hasRememberedAccount,
    isSignedOut: false,
    isLoading: false,
  }),
}));
vi.mock("@/lib/modal/use-modal-url", () => ({
  useModalUrl: () => ({ target: { name: "settings" } }),
}));
vi.mock("@/app/[locale]/components/modal-router/use-auth-gate", () => ({
  default: () => ({ showAuthModal: false }),
}));
vi.mock("@/components/custom/auth/auth-modal", () => ({ default: () => null }));
vi.mock("@/app/[locale]/components/modal-router/public-modals-outlet", () => ({
  default: () => null,
}));
vi.mock(
  "@/app/[locale]/components/modal-router/product-actions-outlet",
  () => ({ default: () => null }),
);
vi.mock("@/app/[locale]/components/modal-router/entity-modal-outlet", () => ({
  default: () => null,
  isEntityTarget: () => false,
}));
vi.mock(
  "@/app/[locale]/components/modal-router/shopping-list-actions-outlet",
  () => ({ default: () => null }),
);
vi.mock(
  "@/components/custom/settings/onboarding/components/onboarding-gate",
  () => ({ default: () => <p>guide required</p> }),
);
// Stands in for the settings form: state seeded once on mount, like useForm's defaults.
vi.mock("@/components/custom/settings/settings-modal-host", () => ({
  default: function SeededOnMount({
    onOpenChange,
  }: {
    onOpenChange: (open: boolean) => void;
  }) {
    const [seededFor] = useState(
      session.user?.id ?? session.saved?.id ?? "seeded with no profile",
    );
    return (
      <>
        <p>{seededFor}</p>
        <button onClick={() => onOpenChange(false)}>close</button>
      </>
    );
  },
}));

describe("ModalRouter", () => {
  beforeEach(() => {
    session.user = { id: "account-a" };
    session.saved = null;
    session.hasRememberedAccount = false;
  });

  it("starts the settings form over when another account signs in", async () => {
    const { rerender } = renderWithProviders(<ModalRouter />);
    expect(await screen.findByText("account-a")).toBeInTheDocument();

    act(() => {
      session.user = { id: "account-b" };
    });
    rerender(<ModalRouter />);

    expect(screen.getByText("account-b")).toBeInTheDocument();
  });

  it("opens the settings from the saved profile when the session is unchecked", async () => {
    session.user = null;
    session.saved = { id: "account-a" };

    renderWithProviders(<ModalRouter />);

    expect(await screen.findByText("account-a")).toBeInTheDocument();
  });

  it("keeps the settings closed until a remembered account is checked", async () => {
    session.user = null;
    session.saved = { id: "account-a" };
    session.hasRememberedAccount = true;
    const { rerender } = renderWithProviders(<ModalRouter />);
    expect(screen.queryByText("account-a")).not.toBeInTheDocument();

    session.hasRememberedAccount = false;
    rerender(<ModalRouter />);
    expect(await screen.findByText("account-a")).toBeInTheDocument();
  });

  it("stops asking for the guide once its missing window was closed", async () => {
    renderWithProviders(<ModalRouter />);
    expect(screen.getByText("guide required")).toBeInTheDocument();

    fireEvent.click(await screen.findByRole("button", { name: "close" }));

    expect(screen.queryByText("guide required")).toBeNull();
  });

  it("does not seed the settings form while the new account's profile loads", () => {
    session.user = null;

    renderWithProviders(<ModalRouter />);

    expect(screen.queryByText("seeded with no profile")).toBeNull();
  });
});
