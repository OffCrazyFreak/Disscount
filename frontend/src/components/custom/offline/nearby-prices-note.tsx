import { WifiOff } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { cn } from "@/lib/utils";
import { formatDate } from "@/utils/format/strings";

interface INearbyPricesNoteProps {
  /** The day the prices are from, null while they come from the internet */
  day: string | null;
  className?: string;
}

/** Says that prices come from this phone and only from nearby stores. */
export default function NearbyPricesNote({
  day,
  className,
}: INearbyPricesNoteProps) {
  const t = useTranslations("common.nearbyPrices");
  const locale = useLocale();

  return (
    <div role="status">
      {day && (
        <p
          className={cn(
            "flex items-center gap-1.5 text-xs text-muted-foreground",
            className,
          )}
        >
          <WifiOff className="size-4 shrink-0" aria-hidden="true" />
          {t("note", { date: formatDate(day, locale) })}
        </p>
      )}
    </div>
  );
}
