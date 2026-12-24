export const PUSH_LOCALES = ["hr", "en", "it", "sl", "de"] as const;

export type PushLocale = (typeof PUSH_LOCALES)[number];

export interface IPushTexts {
  from: (price: string) => string;
  offer: (shop: string, price: string, usual: string) => string;
  pricesOf: (day: string) => string;
  andMore: (first: string, others: number) => string;
  validUntil: (date: string, daysLeft: number) => string;
  cardUntil: (card: string, daysLeft: number) => string;
}

function plural(
  locale: PushLocale,
  count: number,
  forms: Partial<Record<Intl.LDMLPluralRule, string>> & { other: string },
) {
  return forms[new Intl.PluralRules(locale).select(count)] ?? forms.other;
}

// No shop name is ever declined, so a new chain needs no grammar (research of 2026-12-24, docs/PUSH.md).
export const PUSH_TEXTS: Record<PushLocale, IPushTexts> = {
  hr: {
    from: (price) => `od ${price}`,
    offer: (shop, price, usual) => `${shop} ${price}, obično ${usual}`,
    pricesOf: (day) => `cijene od ${day}`,
    andMore: (first, others) => `${first} i još ${others}`,
    validUntil: (date, days) =>
      days === 0
        ? "Vrijedi samo još danas"
        : `Vrijedi do ${date}, još ${days} ${plural("hr", days, { one: "dan", other: "dana" })}`,
    cardUntil: (card, days) =>
      days === 0
        ? `${card} vrijedi samo još danas`
        : `${card} vrijedi još ${days} ${plural("hr", days, { one: "dan", other: "dana" })}`,
  },
  en: {
    from: (price) => `from ${price}`,
    offer: (shop, price, usual) => `${shop} ${price}, usually ${usual}`,
    pricesOf: (day) => `prices of ${day}`,
    andMore: (first, others) => `${first} and ${others} more`,
    validUntil: (date, days) =>
      days === 0
        ? "Valid only today"
        : `Valid until ${date}, ${days} more ${plural("en", days, { one: "day", other: "days" })}`,
    cardUntil: (card, days) =>
      days === 0
        ? `${card} is valid only today`
        : `${card} is valid for ${days} more ${plural("en", days, { one: "day", other: "days" })}`,
  },
  it: {
    from: (price) => `da ${price}`,
    offer: (shop, price, usual) => `${shop} ${price}, di solito ${usual}`,
    pricesOf: (day) => `prezzi del ${day}`,
    andMore: (first, others) =>
      others === 1 ? `${first} e un altro` : `${first} e altri ${others}`,
    validUntil: (date, days) =>
      days === 0
        ? "Valida solo oggi"
        : `Valida fino al ${date}, ancora ${days} ${plural("it", days, { one: "giorno", other: "giorni" })}`,
    cardUntil: (card, days) =>
      days === 0
        ? `${card} vale solo oggi`
        : `${card} vale ancora ${days} ${plural("it", days, { one: "giorno", other: "giorni" })}`,
  },
  sl: {
    from: (price) => `od ${price}`,
    offer: (shop, price, usual) => `${shop} ${price}, običajno ${usual}`,
    pricesOf: (day) => `cene z dne ${day}`,
    andMore: (first, others) => `${first} in še ${others}`,
    validUntil: (date, days) =>
      days === 0
        ? "Velja samo še danes"
        : `Velja do ${date}, še ${days} ${plural("sl", days, { one: "dan", two: "dneva", other: "dni" })}`,
    cardUntil: (card, days) =>
      days === 0
        ? `${card} velja samo še danes`
        : `${card} velja še ${days} ${plural("sl", days, { one: "dan", two: "dneva", other: "dni" })}`,
  },
  de: {
    from: (price) => `ab ${price}`,
    offer: (shop, price, usual) => `${shop} ${price}, sonst ${usual}`,
    pricesOf: (day) => `Preise vom ${day}`,
    andMore: (first, others) =>
      others === 1
        ? `${first} und 1 weiteres`
        : `${first} und ${others} weitere`,
    validUntil: (date, days) =>
      days === 0
        ? "Nur noch heute gültig"
        : `Gültig bis ${date}, noch ${days} ${plural("de", days, { one: "Tag", other: "Tage" })}`,
    cardUntil: (card, days) =>
      days === 0
        ? `${card} gilt nur noch heute`
        : `${card} gilt noch ${days} ${plural("de", days, { one: "Tag", other: "Tage" })}`,
  },
};
