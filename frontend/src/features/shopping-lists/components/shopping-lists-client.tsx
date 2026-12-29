"use client";

import { ListChecks } from "lucide-react";
import { useTranslations } from "next-intl";

import SignedInOnly from "@/components/custom/auth/gate/signed-in-only";
import LoginRequired from "@/components/custom/common/feedback/login-required";
import ShoppingListsContent from "@/features/shopping-lists/components/shopping-lists-content";

export default function ShoppingListsClient() {
  const t = useTranslations("shoppingLists");

  return (
    <SignedInOnly
      signedOut={
        <LoginRequired
          title={t("client.loginTitle")}
          description={t("client.loginDescription")}
          icon={<ListChecks className="size-12 text-primary" />}
        />
      }
    >
      <ShoppingListsContent />
    </SignedInOnly>
  );
}
