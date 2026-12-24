import { Star } from "lucide-react";
import { useTranslations } from "next-intl";

import { openModalUrl } from "@/lib/modal/modal-navigation";

/** Stands where the price in the person's stores would be, until they choose them (owner, 2026-12-24). */
export default function PinStoresButton() {
  const t = useTranslations("watchlist.price");

  return (
    <button
      type="button"
      className="relative z-20 flex cursor-pointer items-center gap-2 rounded-sm text-muted-foreground italic transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      onClick={() => openModalUrl({ name: "settings", tab: "preference" })}
    >
      <Star className="size-6 text-gray-700" aria-hidden="true" />
      <span>{t("setPreferences")}</span>
    </button>
  );
}
