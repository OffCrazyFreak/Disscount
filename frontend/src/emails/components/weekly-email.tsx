import type { ReactNode } from "react";
import { Section, Text } from "react-email";

import EmailButton from "@/emails/components/email-button";
import EmailCard from "@/emails/components/email-card";
import EmailLayout from "@/emails/components/email-layout";
import WeeklyCardsTable, {
  type IWeeklyCardRow,
} from "@/emails/components/weekly-cards-table";
import WeeklyOffersTable, {
  type IWeeklyOfferRow,
} from "@/emails/components/weekly-offers-table";

export interface IWeeklyEmailProps {
  locale: string;
  preview: string;
  heading: string;
  /** How many watched products got cheaper; null when only cards are in it. */
  products: string | null;
  /** Null when only cards are in it. */
  pricesOf: string | null;
  shops: { name: string; logoUrl: string; rows: IWeeklyOfferRow[] }[];
  /** Null when every offer is listed. */
  more: string | null;
  cardsHeading: string;
  cards: IWeeklyCardRow[];
  buttonLabel: string;
  buttonUrl: string;
  footer: ReactNode;
  /** The plain text version, where nothing can be struck through and words have to say it. */
  isText?: boolean;
}

export default function WeeklyEmail({
  locale,
  preview,
  heading,
  products,
  pricesOf,
  shops,
  more,
  cardsHeading,
  cards,
  buttonLabel,
  buttonUrl,
  footer,
  isText = false,
}: IWeeklyEmailProps) {
  return (
    <EmailLayout
      locale={locale}
      preview={preview}
      heading={heading}
      subheading={products}
      footer={footer}
    >
      {shops.map(({ name, logoUrl, rows }) => (
        <EmailCard key={name} title={name} logoUrl={logoUrl}>
          <WeeklyOffersTable rows={rows} isText={isText} />
        </EmailCard>
      ))}

      {more && (
        <Text className="m-0 mt-3 text-center text-sm text-gray-600">
          {more}
        </Text>
      )}

      {cards.length > 0 && (
        <EmailCard title={shops.length > 0 ? cardsHeading : null}>
          <WeeklyCardsTable rows={cards} />
        </EmailCard>
      )}

      <Section className="mt-4">
        <EmailButton href={buttonUrl} label={buttonLabel} />
      </Section>

      {pricesOf && (
        <Text className="m-0 mt-3 text-center text-xs text-gray-600">
          {pricesOf}
        </Text>
      )}
    </EmailLayout>
  );
}
