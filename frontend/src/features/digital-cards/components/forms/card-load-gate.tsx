"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";

import LoadFailed from "@/components/custom/common/feedback/load-failed";
import type { IEditCardLoadState } from "@/features/digital-cards/hooks/use-edit-card";
import { Skeleton } from "@/components/ui/skeleton";

interface ICardLoadGateProps {
  loadState: IEditCardLoadState;
  children: ReactNode;
}

export default function CardLoadGate({
  loadState,
  children,
}: ICardLoadGateProps) {
  const t = useTranslations("digitalCards.form");

  if (loadState.loading) return <Skeleton className="h-64 w-full" />;

  if (loadState.hasFailed) return <LoadFailed isOwnData />;

  if (loadState.notFound) {
    return <p className="text-sm text-muted-foreground">{t("notFound")}</p>;
  }

  return children;
}
