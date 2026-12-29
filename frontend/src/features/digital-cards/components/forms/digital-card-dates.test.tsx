import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FormProvider, useForm } from "react-hook-form";
import { describe, expect, it } from "vitest";

import CardDetailsSection from "@/features/digital-cards/components/forms/card-details-section";
import GiftExpiryField from "@/features/digital-cards/components/forms/fields/gift-expiry-field";
import type { DigitalCardRequest } from "@/lib/api/types";
import { renderWithProviders } from "@/test/render";

function DateFields({ cardType }: Pick<DigitalCardRequest, "cardType">) {
  const form = useForm<DigitalCardRequest>({
    defaultValues: { cardType, expiresOn: "2026-12-31" },
  });

  return (
    <FormProvider {...form}>
      <button onClick={() => form.setValue("cardType", "gift")}>gift</button>
      <GiftExpiryField />
      <CardDetailsSection />
    </FormProvider>
  );
}

describe("the end date of a card", () => {
  it("moves out of the details with its value when the card becomes a gift card", async () => {
    renderWithProviders(<DateFields cardType="loyalty" />);

    // The date is a detail of this card, so the details start open.
    expect(screen.getByLabelText("Vrijedi od")).toBeInTheDocument();
    expect(screen.getAllByLabelText("Vrijedi do")).toHaveLength(1);

    await userEvent.click(screen.getByRole("button", { name: "gift" }));

    const date = screen.getByLabelText("Vrijedi do");
    expect(date).toHaveValue("2026-12-31");
    expect(date).toHaveAccessibleDescription(
      "Javit ćemo ti u obavijestima 7 dana prije.",
    );
    expect(screen.queryByLabelText("Vrijedi od")).not.toBeInTheDocument();
  });
});
