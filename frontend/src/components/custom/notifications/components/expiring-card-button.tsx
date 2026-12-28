import { useId } from "react";
import { ChevronRight, CreditCard } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import StoreChainLogo from "@/components/custom/store-chain/store-chain-logo";
import { Badge } from "@/components/ui/badge";
import { openModalUrl } from "@/lib/modal/modal-navigation";
import type { IEndingCard } from "@/lib/notifications/use-expiring-cards";
import { formatDate } from "@/utils/format/strings";

interface IExpiringCardButtonProps {
  card: IEndingCard;
  onSelect: () => void;
}

export default function ExpiringCardButton({
  card,
  onSelect,
}: IExpiringCardButtonProps) {
  const t = useTranslations("common.notifications");
  const locale = useLocale();
  const id = useId();

  function openCard() {
    onSelect();
    openModalUrl({ name: "digital-card", action: "view", id: card.cardId });
  }

  return (
    <button
      type="button"
      onClick={openCard}
      // One id per part, or a screen reader runs the words together.
      aria-labelledby={`${id}-name ${id}-new`}
      aria-describedby={`${id}-until`}
      className="flex w-full cursor-pointer items-center gap-3 px-4 py-2 text-left transition-colors hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    >
      <span
        className="relative grid size-8 shrink-0 place-items-center overflow-hidden rounded-sm border bg-white"
        aria-hidden="true"
      >
        {card.chainCode ? (
          <StoreChainLogo
            chain={card.chainCode}
            width={32}
            height={32}
            className="object-contain"
          />
        ) : (
          <CreditCard className="size-4 text-muted-foreground" />
        )}
      </span>

      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span id={`${id}-name`} className="min-w-0 truncate">
            {card.cardName}
          </span>

          {card.isNew && (
            <Badge id={`${id}-new`} variant="primarySoft">
              {t("new")}
            </Badge>
          )}
        </span>

        <span
          id={`${id}-until`}
          className="block text-xs text-muted-foreground"
        >
          {t("cardUntil", {
            days: card.daysLeft,
            date: formatDate(card.expiresOn, locale),
          })}
        </span>
      </span>

      <ChevronRight
        className="size-4 shrink-0 text-muted-foreground"
        aria-hidden="true"
      />
    </button>
  );
}
