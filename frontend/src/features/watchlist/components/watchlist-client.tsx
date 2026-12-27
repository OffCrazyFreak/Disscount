"use client";

import { Eye } from "lucide-react";
import { useTranslations } from "next-intl";

import SignedInOnly from "@/components/custom/auth/gate/signed-in-only";
import LoginRequired from "@/components/custom/common/feedback/login-required";
import WatchlistContent from "@/features/watchlist/components/watchlist-content";

export default function WatchlistClient() {
  const t = useTranslations("watchlist");

  return (
    <SignedInOnly
      signedOut={
        <LoginRequired
          title={t("client.loginTitle")}
          description={t("client.loginDescription")}
          icon={<Eye className="size-12 text-primary" />}
        />
      }
    >
      <WatchlistContent />
    </SignedInOnly>
  );
}
