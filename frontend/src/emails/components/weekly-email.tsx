import type { ReactNode } from "react";
import { Button, Heading, Section, Text } from "react-email";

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
  /** Null when only cards are in it. */
  pricesOf: string | null;
  shops: { name: string; rows: IWeeklyOfferRow[] }[];
  /** Null when every offer is listed. */
  more: string | null;
  cardsHeading: string;
  cards: IWeeklyCardRow[];
  buttonLabel: string;
  buttonUrl: string;
  footer: ReactNode;
}

const SECTION_HEADING = "m-0 mt-5 mb-1 text-base font-bold text-gray-900";

export default function WeeklyEmail({
  locale,
  preview,
  heading,
  pricesOf,
  shops,
  more,
  cardsHeading,
  cards,
  buttonLabel,
  buttonUrl,
  footer,
}: IWeeklyEmailProps) {
  return (
    <EmailLayout locale={locale} preview={preview} footer={footer}>
      <Heading
        as="h1"
        className="m-0 mb-1 text-xl leading-7 font-bold text-gray-900"
      >
        {heading}
      </Heading>

      {pricesOf && (
        <Text className="m-0 text-sm text-gray-600">{pricesOf}</Text>
      )}

      {shops.map(({ name, rows }) => (
        <Section key={name}>
          <Heading as="h2" className={SECTION_HEADING}>
            {name}
          </Heading>
          <WeeklyOffersTable rows={rows} />
        </Section>
      ))}

      {more && <Text className="m-0 mt-3 text-sm text-gray-600">{more}</Text>}

      {cards.length > 0 && (
        <Section>
          {shops.length > 0 && (
            <Heading as="h2" className={SECTION_HEADING}>
              {cardsHeading}
            </Heading>
          )}
          <WeeklyCardsTable rows={cards} />
        </Section>
      )}

      <Section className="mt-6">
        <Button
          href={buttonUrl}
          className="box-border block rounded-md bg-brand px-6 py-3 text-center text-sm font-semibold text-white no-underline"
        >
          {buttonLabel}
        </Button>
      </Section>
    </EmailLayout>
  );
}
