import { useState } from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { HEADER_SLOT_ID } from "@/components/custom/header/header-slot";
import { SidebarProvider } from "@/components/ui/sidebar";
import { CameraScannerProvider } from "@/context/scanner-context";
import MapSearchBar from "@/features/map/components/search/map-search-bar";
import { renderWithProviders } from "@/test/render";

// Boundaries the suite cannot run: the session, the App Router and the camera.
vi.mock("@/context/user-context", () => ({
  useUser: () => ({ isAuthenticated: false, isInitializing: false }),
}));
// A live session store outlives the file by a second and then touches a window that is gone.
vi.mock("@/lib/auth/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth/client")>()),
  useSession: () => ({ data: null, isPending: false }),
}));
vi.mock("@/components/scanner/camera-scanner", () => ({ default: () => null }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/i18n/navigation", () => ({
  usePathname: () => "/map",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

function Harness({ onOuterEscape }: { onOuterEscape: () => void }) {
  const [isOpen, setOpen] = useState(false);

  return (
    <div
      onKeyDown={(event) => {
        if (event.key === "Escape") onOuterEscape();
      }}
    >
      <SidebarProvider>
        <CameraScannerProvider>
          <MapSearchBar isOpen={isOpen} onOpenChange={setOpen}>
            <p>store list</p>
          </MapSearchBar>
        </CameraScannerProvider>
      </SidebarProvider>
    </div>
  );
}

describe("MapSearchBar", () => {
  // jsdom has no matchMedia, which the sidebar asks for the phone breakpoint.
  beforeEach(() => {
    // The shared header's slot, already on the page from the app layout.
    document.body.innerHTML = `<div data-header-frame><div id="${HEADER_SLOT_ID}"></div></div>`;
    // jsdom has no ResizeObserver; the frame's box only drives the animation.
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(private callback: () => void) {}
        observe() {
          this.callback();
        }
        disconnect() {}
      },
    );
    vi.stubGlobal("matchMedia", () => ({
      matches: true,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
  });

  it("opens on a press of the field, and the back arrow closes it", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness onOuterEscape={vi.fn()} />);

    expect(screen.queryByText("store list")).not.toBeInTheDocument();

    await user.click(
      screen.getByRole("searchbox", { name: "Trgovina, grad ili adresa" }),
    );
    expect(await screen.findByText("store list")).toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen.queryByRole("button", {
          name: "Prikaži ili sakrij bočnu traku",
        }),
      ).toBeNull(),
    );

    await user.click(screen.getByRole("button", { name: "Natrag na kartu" }));
    expect(
      screen.getByRole("searchbox", { name: "Trgovina, grad ili adresa" }),
    ).not.toHaveFocus();
    expect(
      await screen.findByRole("button", {
        name: "Prikaži ili sakrij bočnu traku",
      }),
    ).toBeInTheDocument();
  });

  it("keeps Escape to itself, so an open store sheet stays open", async () => {
    const onOuterEscape = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(<Harness onOuterEscape={onOuterEscape} />);

    const field = screen.getByRole("searchbox", {
      name: "Trgovina, grad ili adresa",
    });
    await user.click(field);
    fireEvent.keyDown(field, { key: "Escape" });

    expect(onOuterEscape).not.toHaveBeenCalled();
    expect(
      await screen.findByRole("button", {
        name: "Prikaži ili sakrij bočnu traku",
      }),
    ).toBeInTheDocument();
  });

  it("hands focus back to the field when a key closes it", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness onOuterEscape={vi.fn()} />);

    const field = screen.getByRole("searchbox", {
      name: "Trgovina, grad ili adresa",
    });
    await user.click(field);
    await screen.findByText("store list");

    screen.getByRole("button", { name: "Natrag na kartu" }).focus();
    await user.keyboard("{Enter}");

    await waitFor(() =>
      expect(screen.queryByText("store list")).not.toBeInTheDocument(),
    );
    expect(field).toHaveFocus();
  });

  // A language switch remounts the layout, header and map in one render.
  it("finds a header slot that mounts in the same render", async () => {
    document.body.innerHTML = "";
    renderWithProviders(
      <>
        <div data-header-frame>
          <div id={HEADER_SLOT_ID} />
        </div>
        <Harness onOuterEscape={vi.fn()} />
      </>,
    );

    expect(
      await screen.findByRole("searchbox", {
        name: "Trgovina, grad ili adresa",
      }),
    ).toBeInTheDocument();
  });
});
