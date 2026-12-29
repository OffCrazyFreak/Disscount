import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import OfflinePricesSettings from "@/components/custom/settings/components/offline-prices-settings";
import { renderWithProviders } from "@/test/render";
import { getAppStorage, setAppStorage } from "@/utils/browser/storage/core";

const phone = vi.hoisted(() => ({
  held: undefined as object | undefined,
  keep: vi.fn(async () => true),
}));

vi.mock("@/lib/offline/prices/files/price-files-store", () => ({
  readHeld: async () => phone.held,
}));

vi.mock("@/lib/offline/prices/files/refresh-offline-prices", () => ({
  deleteOfflinePrices: async () => {
    phone.held = undefined;
  },
}));

vi.mock("@/lib/offline/prices/keep-prices-near", () => ({
  keepPricesNear: phone.keep,
}));

vi.mock("@/lib/offline/prices/use-kept-places", () => ({
  useKeptPlaces: () => ({ stores: [], towns: ["Zagreb"], favorites: [] }),
}));

describe("the settings of prices without signal", () => {
  beforeEach(() => {
    phone.held = {
      day: "2026-12-24",
      bytes: 10_755_667,
      prices: ["saved"],
      leftOut: [],
    };
    phone.keep.mockClear();
    setAppStorage({ offlinePrices: undefined });
  });

  it("shows a space warning without a date for a failed download", async () => {
    phone.held = {
      day: "2026-12-24",
      noSpace: true,
      bytes: 0,
      names: [],
      prices: [],
      leftOut: [],
    };
    renderWithProviders(<OfflinePricesSettings />);
    expect(
      await screen.findByText("Nema dovoljno mjesta za cijene bez signala."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/24.12.2026/)).not.toBeInTheDocument();
  });

  it("say how much the phone keeps and from which day", async () => {
    renderWithProviders(<OfflinePricesSettings />);

    expect(
      await screen.findByText("Zauzima 10,8 MB. Cijene su od 24.12.2026."),
    ).toBeInTheDocument();
  });

  it("delete the prices when switched off, and download them when back on", async () => {
    const user = userEvent.setup();
    renderWithProviders(<OfflinePricesSettings />);
    const keep = screen.getByRole("switch", {
      name: "Čuvaj cijene na ovom uređaju",
    });

    await user.click(keep);
    await waitFor(() => expect(phone.held).toBeUndefined());
    expect(getAppStorage().offlinePrices).toEqual({ isOff: true });
    expect(phone.keep).not.toHaveBeenCalled();

    await user.click(keep);
    expect(phone.keep).toHaveBeenCalledWith(expect.anything(), { force: true });
  });
});
