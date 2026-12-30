import { accentedPattern } from "./fold.js";

const RANKING_VARIANTS = ["protein", "vegan", "keto", "low carb"];
const RANKING_PATTERN = `\\m(${RANKING_VARIANTS.join("|")})`;

const SEPARATOR = "[[:space:]-]+";
const OPTIONAL_SEPARATOR = "[[:space:]-]*";
const WITH = `(?:s|sa|sadrzi|with|contains)${SEPARATOR}`;
const FREE_SUFFIX = `(?!${SEPARATOR}free\\M)`;
const SUGAR_ADDED = `${SEPARATOR}(?:[0-9]+[[:space:]]*g${SEPARATOR})?add(?:ed)?`;
const ADDED_SUFFIX = `(?!${SUGAR_ADDED}\\M)`;
const SUGAR_SUFFIX = `(?!${SEPARATOR}(?:alcohols?|substitutes?|alternatives?)\\M)`;
const ADDED_SUGAR = `(?:dod[.][[:space:]]*sec|dodan(?:og|oga|ih|im|i|e)${SEPARATOR}sec(?:er|era|erom|ere)|(?:dodatka|dodavanja)${SEPARATOR}secera)`;
const WITH_ADDED_SUGAR = `${WITH}(?:${ADDED_SUGAR}|added${SEPARATOR}sugars?${FREE_SUFFIX}${SUGAR_SUFFIX})`;
const ADJECTIVE_ENDING = "(?:an|ni|na|no|ne|nog|noj|nom|nih|nim)";

const NO_ADDED_SUGAR = `bez${SEPARATOR}${ADDED_SUGAR}|(?:no|without)${SEPARATOR}added${SEPARATOR}sugars?${FREE_SUFFIX}${SUGAR_SUFFIX}|(?:no|zero)${SEPARATOR}sugars?${SUGAR_ADDED}`;

// These tags only prove a store named the sauce. They never demote a product in category order.
const SAUCES = [
  {
    variant: "@sauce:senf",
    hints: ["senf", "mustard", "moutarde", "gorusic"],
    positive: "senf[a-z]*|mustard|moutarde|gorusic[a-z]*",
  },
  {
    variant: "@sauce:majoneza",
    hints: ["majonez", "mayo"],
    positive: "majonez[a-z]*|mayo|mayonnaise",
  },
  {
    variant: "@sauce:ketchup",
    hints: ["kecap", "ketchup", "ketch"],
    positive: "kecap[a-z]*|ketchup[a-z]*|ketch[[:space:]-]+up",
  },
];

const CLAIMS = [
  {
    variant: "bez alkohol",
    hints: ["alkohol", "alcohol"],
    positive: `alkoholfrei|bez${OPTIONAL_SEPARATOR}alkohola|bez${OPTIONAL_SEPARATOR}alkohol${ADJECTIVE_ENDING}|alcohol${OPTIONAL_SEPARATOR}free|non${OPTIONAL_SEPARATOR}alcoholic|without${SEPARATOR}alcohol`,
    negative: `${WITH}(?:alkohol(?:om)?|alcohol${FREE_SUFFIX})`,
  },
  {
    variant: "bez kofein",
    hints: ["kofein", "caffeine", "decaf"],
    positive: `decaf(?:feinated)?|dekofeiniziran[a-z]*|bez${OPTIONAL_SEPARATOR}kofeina|be[zs]${OPTIONAL_SEPARATOR}kofeins(?:ki|ka|ko|ke|kog|koj|kom|kih|kim)|caffeine${OPTIONAL_SEPARATOR}free|without${SEPARATOR}caffeine`,
    negative: `${WITH}(?:kofein(?:om)?|caffeine${FREE_SUFFIX})`,
  },
  {
    variant: "bez dodanog secer",
    hints: ["secer", "sugar", "dod."],
    positive: NO_ADDED_SUGAR,
    negative: WITH_ADDED_SUGAR,
  },
  {
    variant: "bez glutena",
    hints: ["gluten", "gluteen"],
    positive: `bez${OPTIONAL_SEPARATOR}glutena|bez${OPTIONAL_SEPARATOR}glutens(?:ki|ka|ko|ke|kog|koj|kom|kih|kim)|glutee?n${OPTIONAL_SEPARATOR}free|without${SEPARATOR}gluten`,
    negative: `${WITH}(?:gluten(?:om)?)${FREE_SUFFIX}`,
  },
  {
    variant: "bez laktoz",
    hints: ["laktoz", "lactose"],
    positive: `bez${OPTIONAL_SEPARATOR}laktoze|bez${OPTIONAL_SEPARATOR}laktoz${ADJECTIVE_ENDING}|lactose${OPTIONAL_SEPARATOR}free|without${SEPARATOR}lactose`,
    negative: `${WITH}(?:laktoz(?:a|u|om)|lactose${FREE_SUFFIX})`,
  },
  {
    variant: "bez secer",
    hints: ["secer", "sugar", "dod."],
    positive: `bez${OPTIONAL_SEPARATOR}secera|be[zs]${OPTIONAL_SEPARATOR}secer${ADJECTIVE_ENDING}|(?:sugar${OPTIONAL_SEPARATOR}free|(?:no|zero|without)${SEPARATOR}sugars?${ADDED_SUFFIX})${SUGAR_SUFFIX}`,
    negative: `(?:manje|smanjen udio)${SEPARATOR}secera|less${SEPARATOR}sugar|${WITH}(?:(?:prirodn(?:i|e|im) )?sec(?:er|ere|erom)|sugars?${FREE_SUFFIX}${SUGAR_SUFFIX})|${WITH_ADDED_SUGAR}|${NO_ADDED_SUGAR}`,
  },
];

function hasHint(foldedTitle: string, hints: readonly string[]): string {
  const parts = hints.map((hint) => `'%${hint.replaceAll(" ", "%")}%'`);
  return `${foldedTitle} LIKE ANY (ARRAY[${parts.join(", ")}])`;
}

function wholePhrase(pattern: string): string {
  return `\\m(?:${pattern})\\M`;
}

const TITLE_HINTS = [
  ...new Set([
    ...RANKING_VARIANTS,
    ...[...CLAIMS, ...SAUCES].flatMap(({ hints }) => hints),
  ]),
];

/** Evidence from one folded retailer title, with opposing claims kept for the product-level vote. */
export function titleVariants(foldedTitle: string): string {
  const rules = [
    ...CLAIMS,
    ...SAUCES.map((sauce) => ({ ...sauce, negative: null })),
  ].map(
    ({ variant, hints, positive, negative }) =>
      `('${variant}', ${hasHint("title", hints)}, '${wholePhrase(positive)}', ${negative ? `'${wholePhrase(negative)}'` : "NULL"})`,
  );

  return `
    WITH candidate AS (
      SELECT ${foldedTitle} AS title WHERE ${hasHint(foldedTitle, TITLE_HINTS)})
    SELECT m[1] AS variant, false AS contradicts
    FROM candidate CROSS JOIN LATERAL regexp_matches(
      CASE WHEN ${hasHint("title", RANKING_VARIANTS)} THEN regexp_replace(title, '[^a-z0-9]+', ' ', 'g') END,
      '${RANKING_PATTERN}', 'g') AS m
    UNION ALL
    SELECT variant, contradicts
    FROM candidate
    CROSS JOIN LATERAL (VALUES ${rules.join(",\n      ")}) AS rule(variant, relevant, positive, negative)
    CROSS JOIN LATERAL (
      SELECT CASE WHEN relevant AND negative IS NOT NULL THEN title ~ negative ELSE false END AS contradicts) AS opposed
    WHERE CASE WHEN contradicts THEN true WHEN relevant THEN title ~ positive ELSE false END`;
}

// Reuse the filter vocabulary when removing a disputed claim from the displayed, accented text.
export function disputedPattern() {
  const patterns = CLAIMS.map(({ variant, positive }) => {
    const accented = accentedPattern(positive);
    return `WHEN '${variant}' THEN '${wholePhrase(accented)}'`;
  });
  return `CASE variant ${patterns.join(" ")} END`;
}
