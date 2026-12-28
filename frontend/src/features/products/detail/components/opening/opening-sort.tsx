import { useTranslations } from "next-intl";
import { ChevronDownIcon, MapPinned } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";

/** Looks like the sort select and the map link above the chains. */
export default function OpeningSort() {
  const t = useTranslations("productDetail");

  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <span className="shrink-0 text-sm text-muted-foreground">
          {t("sort.label")}
        </span>

        <span className="flex h-10 w-full items-center justify-between gap-2 rounded-md border border-input bg-background px-3 py-2 text-sm whitespace-nowrap shadow-xs sm:w-60">
          {t("sort.stores")}
          <ChevronDownIcon className="size-5 shrink-0 text-muted-foreground" />
        </span>
      </div>

      <span className={buttonVariants({ variant: "outline", size: "sm" })}>
        <MapPinned />
        {t("chains.whereToBuy")}
      </span>
    </div>
  );
}
