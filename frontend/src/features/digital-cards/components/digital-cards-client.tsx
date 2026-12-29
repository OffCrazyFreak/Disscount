"use client";

import { CreditCard } from "lucide-react";
import { useTranslations } from "next-intl";

import SignedInOnly from "@/components/custom/auth/gate/signed-in-only";
import LoginRequired from "@/components/custom/common/feedback/login-required";
import DigitalCardsContent from "@/features/digital-cards/components/digital-cards-content";

export default function DigitalCardsClient() {
  const t = useTranslations("digitalCards");

  return (
    <SignedInOnly
      signedOut={
        <LoginRequired
          title={t("list.loginTitle")}
          description={t("list.loginDescription")}
          icon={<CreditCard className="size-12 text-primary" />}
        />
      }
    >
      <DigitalCardsContent />
    </SignedInOnly>
  );
}
