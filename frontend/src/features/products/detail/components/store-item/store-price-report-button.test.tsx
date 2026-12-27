import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import StorePriceReportButton from "@/features/products/detail/components/store-item/store-price-report-button";
import type { ProductResponse, StorePrice } from "@/lib/cijene-api/schemas";
import { openModalUrl } from "@/lib/modal/modal-navigation";
import { renderWithProviders } from "@/test/render";
import { getFormDraft, setFormDraft } from "@/utils/browser/local-storage";

vi.mock("@/lib/modal/modal-navigation", () => ({ openModalUrl: vi.fn() }));

const price = {
  chain: "konzum",
  price_date: "2026-12-26",
  regular_price: 1.99,
  special_price: 1.49,
  store: { code: "0301", address: "Ilica 1", city: "Zagreb" },
} as unknown as StorePrice;

const product = {
  ean: "3850104051029",
  name: "Mlijeko",
} as unknown as ProductResponse;

async function report() {
  renderWithProviders(
    <StorePriceReportButton price={price} product={product} />,
  );
  await userEvent.click(
    screen.getByRole("button", {
      name: "Prijavi krivu cijenu, Konzum, Ilica 1, Zagreb",
    }),
  );
}

describe("StorePriceReportButton", () => {
  beforeEach(() => localStorage.clear());

  it("opens the contact form with the product, the store and the price shown", async () => {
    await report();

    const draft = getFormDraft("contact")?.values;
    expect(draft?.subject).toBe("Kriva cijena: Mlijeko");
    expect(draft?.message).toContain("barkod 3850104051029");
    expect(draft?.message).toContain("Konzum, Ilica 1, Zagreb (konzum:0301)");
    expect(draft?.message).toMatch(/1,49/);
    expect(openModalUrl).toHaveBeenCalledWith({ name: "contact" });
  });

  it("replaces an earlier report left untouched, keeping a typed email", async () => {
    setFormDraft("contact-prefill", { subject: "A", message: "B" });
    setFormDraft("contact", {
      subject: "A",
      message: "B",
      email: "kupac@example.com",
    });

    await report();

    expect(getFormDraft("contact")?.values).toMatchObject({
      subject: "Kriva cijena: Mlijeko",
      email: "kupac@example.com",
    });
  });

  it("keeps a report whose message the shopper cleared", async () => {
    setFormDraft("contact-prefill", { subject: "A", message: "B" });
    setFormDraft("contact", { subject: "A" });

    await report();

    expect(getFormDraft("contact")?.values).toEqual({ subject: "A" });
  });

  it("never overwrites a message the shopper has started", async () => {
    setFormDraft("contact", { message: "Moja poruka" });

    await report();

    expect(getFormDraft("contact")?.values).toEqual({
      message: "Moja poruka",
    });
  });
});
