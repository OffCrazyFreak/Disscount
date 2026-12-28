"use client";

import { useTranslations } from "next-intl";
import { useFormContext, useWatch } from "react-hook-form";

import CardDateField from "@/features/digital-cards/components/forms/fields/card-date-field";
import type { DigitalCardRequest } from "@/lib/api/types";

/** Gift cards are the ones that run out, so their date is not hidden under the details (owner, 2026-12-24). */
export default function GiftExpiryField() {
  const t = useTranslations("digitalCards.form");
  const { control } = useFormContext<DigitalCardRequest>();
  const cardType = useWatch({ control, name: "cardType" });

  if (cardType !== "gift") return null;

  return <CardDateField name="expiresOn" hint={t("validUntilHint")} />;
}
