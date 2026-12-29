import { useTranslations } from "next-intl";

import ExpiringCardButton from "@/components/custom/notifications/components/expiring-card-button";
import type { IEndingCard } from "@/lib/notifications/use-expiring-cards";

interface IExpiringCardsListProps {
  titleId: string;
  cards: IEndingCard[];
  onSelect: () => void;
}

/** Above the shops, because a busy day would push it out of sight while it counts as seen (owner, 2026-12-24). */
export default function ExpiringCardsList({
  titleId,
  cards,
  onSelect,
}: IExpiringCardsListProps) {
  const t = useTranslations("common.notifications");

  return (
    <section aria-labelledby={titleId} className="border-b pb-1">
      <h2 id={titleId} className="px-4 pt-3 pb-1">
        {t("cardsTitle")}
      </h2>

      <ul>
        {cards.map((card) => (
          <li key={card.id}>
            <ExpiringCardButton card={card} onSelect={onSelect} />
          </li>
        ))}
      </ul>
    </section>
  );
}
