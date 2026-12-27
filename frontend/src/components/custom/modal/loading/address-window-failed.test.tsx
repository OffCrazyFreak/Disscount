import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import AddressWindowFailed from "@/components/custom/modal/loading/address-window-failed";
import { renderWithProviders } from "@/test/render";

const recovery = vi.hoisted(() => ({ reload: vi.fn() }));

vi.mock("@/lib/pwa/chunk-load-recovery", () => ({
  reloadForNewBuild: recovery.reload,
}));

beforeEach(() => recovery.reload.mockReset());

describe("AddressWindowFailed", () => {
  it("leaves the page alone once the window was closed", () => {
    renderWithProviders(<AddressWindowFailed open={false} />);

    expect(recovery.reload).not.toHaveBeenCalled();
  });

  it("shows nothing while the page reloads", () => {
    recovery.reload.mockReturnValue(true);
    renderWithProviders(<AddressWindowFailed open />);

    expect(recovery.reload).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shows the message when a reload was tried just before", () => {
    recovery.reload.mockReturnValue(false);
    renderWithProviders(<AddressWindowFailed open />);

    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
