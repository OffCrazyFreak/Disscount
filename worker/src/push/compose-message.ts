import { CHAIN_NAMES } from "../stores/chain-names.js";
import { PUSH_TEXTS, type PushLocale } from "./push-texts.js";

/** What a price drop's row holds (docs/WATCHLIST.md section 7). */
export interface IOfferNews {
  name: string;
  sizeAmount: number | null;
  sizeUnit: string | null;
  usualCents: number;
  priceDate: string;
  /** Cheapest first. */
  shops: { chain: string; avgCents: number; lowestCents: number }[];
}

export interface ICardNews {
  cardName: string;
  expiresOn: string;
}

export interface INews {
  offers: IOfferNews[];
  cards: ICardNews[];
}

export interface IMessage {
  title: string;
  body: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

const INTL_LOCALES: Record<PushLocale, string> = {
  hr: "hr",
  en: "en-GB",
  it: "it",
  sl: "sl",
  de: "de",
};

// More never fits a phone's line, and the ones left out have the fewest products.
const SHOPS_NAMED = 4;

// Push services refuse a message over about 4 KB, and the bell has the rest.
const CARDS_NAMED = 3;

function dateIn(locale: PushLocale, date: string) {
  return new Intl.DateTimeFormat(INTL_LOCALES[locale], {
    dateStyle: "short",
    timeZone: "UTC",
  })
    .formatToParts(new Date(date))
    .map((part) => (part.type === "year" ? date.slice(0, 4) : part.value))
    .join("")
    .replaceAll(" ", "");
}

function shopName(chain: string) {
  return CHAIN_NAMES[chain] ?? chain;
}

function priceIn(locale: PushLocale, cents: number) {
  return new Intl.NumberFormat(INTL_LOCALES[locale], {
    style: "currency",
    currency: "EUR",
  }).format(cents / 100);
}

/** 0.25 kg reads as 250 g on a shelf. */
function sizeIn(locale: PushLocale, { sizeAmount, sizeUnit }: IOfferNews) {
  if (!sizeAmount || !sizeUnit) return "";

  const smaller = { kg: "g", l: "ml" }[sizeUnit];
  const [amount, unit] =
    smaller && sizeAmount < 1
      ? [sizeAmount * 1000, smaller]
      : [sizeAmount, sizeUnit];

  return ` ${new Intl.NumberFormat(INTL_LOCALES[locale]).format(amount)} ${unit}`;
}

function savedShare({ usualCents, shops }: IOfferNews) {
  return (usualCents - shops[0]!.avgCents) / usualCents;
}

function bestFirst(offers: IOfferNews[]) {
  return offers.toSorted((a, b) => savedShare(b) - savedShare(a));
}

function shopCounts(offers: IOfferNews[]) {
  const counts = new Map<string, number>();

  for (const { chain } of offers.flatMap(({ shops }) => shops)) {
    counts.set(chain, (counts.get(chain) ?? 0) + 1);
  }

  return [...counts]
    .map(([chain, count]) => ({ shop: shopName(chain), count }))
    .toSorted((a, b) => b.count - a.count || a.shop.localeCompare(b.shop, "hr"))
    .slice(0, SHOPS_NAMED)
    .map(({ shop, count }) => `${shop} ${count}`)
    .join(", ");
}

function offerMessage(
  offers: IOfferNews[],
  locale: PushLocale,
  today: string,
): IMessage {
  const texts = PUSH_TEXTS[locale];
  const [best, ...others] = bestFirst(offers);
  const product = best!.name + sizeIn(locale, best!);
  const { chain, avgCents, lowestCents } = best!.shops[0]!;
  const price = priceIn(locale, lowestCents);

  const body =
    others.length > 0
      ? shopCounts(offers)
      : texts.offer(
          shopName(chain),
          lowestCents < avgCents ? texts.from(price) : price,
          priceIn(locale, best!.usualCents),
        );

  return {
    title: others.length > 0 ? texts.andMore(product, others.length) : product,
    // Prices of an earlier day say so, because the shop may have changed them since.
    body:
      best!.priceDate < today
        ? `${body}, ${texts.pricesOf(dateIn(locale, best!.priceDate))}`
        : body,
  };
}

function daysLeft(expiresOn: string, today: string) {
  return (Date.parse(expiresOn) - Date.parse(today)) / DAY_MS;
}

function cardMessage(
  cards: ICardNews[],
  locale: PushLocale,
  today: string,
): IMessage {
  const texts = PUSH_TEXTS[locale];
  const [first, ...others] = cards;
  const { cardName, expiresOn } = first!;

  return {
    title:
      others.length > 0 ? texts.andMore(cardName, others.length) : cardName,
    body: texts.validUntil(
      dateIn(locale, expiresOn),
      daysLeft(expiresOn, today),
    ),
  };
}

/** Product first, and a card as a second line, or alone when no product is new (owner, 2026-12-24). */
export function composeMessage(
  { offers, cards }: INews,
  locale: PushLocale,
  today: string,
): IMessage {
  const soonest = cards.toSorted((a, b) =>
    a.expiresOn.localeCompare(b.expiresOn),
  );

  if (offers.length === 0) return cardMessage(soonest, locale, today);

  const message = offerMessage(offers, locale, today);
  const cardLines = soonest
    .slice(0, CARDS_NAMED)
    .map(({ cardName, expiresOn }) =>
      PUSH_TEXTS[locale].cardUntil(cardName, daysLeft(expiresOn, today)),
    );

  return { ...message, body: [message.body, ...cardLines].join("\n") };
}
