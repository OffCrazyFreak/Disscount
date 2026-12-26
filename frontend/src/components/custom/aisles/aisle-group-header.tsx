"use client";

import { useTranslations } from "next-intl";

import type { AisleId } from "@/lib/aisles/aisle-order";

interface IAisleGroupHeaderProps {
  /** Null for "Ostalo". */
  aisleId: AisleId | null;
  summary: string;
}

export default function AisleGroupHeader({
  aisleId,
  summary,
}: IAisleGroupHeaderProps) {
  const tAisles = useTranslations("aisles");
  const t = useTranslations("common.aisleGroups");

  return (
    // Above the first row's stretched link, which reaches up over this header.
    <div className="relative z-10 flex items-baseline justify-between gap-3 px-1 pb-2">
      <h3 className="min-w-0 truncate font-semibold">
        {aisleId ? tAisles(aisleId) : t("other")}
      </h3>
      <p className="shrink-0 text-sm text-muted-foreground">{summary}</p>
    </div>
  );
}
