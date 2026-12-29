import { changesPairs } from "../pair-count.js";
import { hasUnsupportedClaim } from "./dietary-claims.js";
import type { IAnswer } from "./parse-answers.js";
import type { IStoreRow } from "./prompt.js";
import { normalizeSize, tidyName } from "./tidy-name.js";

const STRANGE_LETTER = /[^A-Za-zÀ-žǄ-ǌ0-9 .,'’&%°"/()+\-–!:×®™½²]/;
const COMPANY = /\bd\.\s?o\.\s?o|\bd\.\s?d\./i;

function fold(text: string) {
  return text
    .toLowerCase()
    .replaceAll("đ", "d")
    .normalize("NFD")
    .replace(/[^a-z0-9]/g, "");
}

const digits = (text: string) => text.match(/\d+/g) ?? [];

// Case counts, article codes, years and sizes are no fact a cleaned name has to keep.
function keptNumbers(name: string) {
  const text = name
    .replace(/-?\s*\d+\s*\/\s*1\s*-?|\(\d+\)|#\d+|\b\d{5,}\b/g, " ")
    .replace(
      /-\s?\d+\s?%|\(PAL[^)]*\)|(?:SERIE )?20[23]\d|\b9999\b|\b\d{4}-\d{4}\b|\*?OS\d+|\bSK\d+|(?<=\d)\/1\b/g,
      " ",
    )
    .replace(/\d+(?:[.,]\d+)?\s*(?:kg|g|gr|ml|l|dl|kom)\b/gi, "");

  return new Set(digits(text));
}

// Numbers every store's name states, and the answer says nowhere.
function losesNumber(variants: IStoreRow[], answer: IAnswer, shown: string) {
  const sets = variants.map(({ name }) => keptNumbers(name ?? ""));
  const [first, ...rest] = sets;
  const shared = [...(first ?? [])].filter((number) =>
    rest.every((set) => set.has(number)),
  );
  const grams = /^([\d.]+) (kg|l)$/.exec(answer.size);
  const said = new Set(
    digits(
      `${shown} ${answer.size.replaceAll(".", " ")} ${answer.packs} ${grams ? Number(grams[1]) * 1000 : ""}`,
    ),
  );

  return shared.some(
    (number) => !said.has(number) && number !== "1" && number !== "25",
  );
}

// Within 3%, the tolerance the size rules use.
function sameSize(size: string, rule: string) {
  const [amount, unit] = size.split(" ");
  const [ruleAmount, ruleUnit] = rule.split(" ");

  return (
    unit === ruleUnit &&
    Math.abs(Number(amount) - Number(ruleAmount)) <= 0.03 * Number(ruleAmount)
  );
}

const WEIGHT_RANGE =
  /\b\d+(?:[.,]\d+)?\s*(?:kg|gr?)?\s*(?:[-\u2013\u2014]|do)\s*\d+(?:[.,]\d+)?\s*(?:kg|gr?)\b/i;

function normalizedRange(text: string) {
  return text
    .match(WEIGHT_RANGE)?.[0]
    .toLowerCase()
    .replace(/\s+/g, "")
    .replaceAll(",", ".")
    .replace(/do|[\u2013\u2014]/, "-");
}

function hasWeightRange(row: IStoreRow) {
  return [row.name, row.unit, row.quantity].some((value) =>
    WEIGHT_RANGE.test(value ?? ""),
  );
}

function fixesWeight(
  variants: IStoreRow[],
  name: string,
  size: string,
  rule: string,
) {
  if (!variants.some(hasWeightRange)) return false;
  const fixed = /\b\d+(?:[.,]\d+)?\s*(?:kg|gr?)\b/gi;
  const standalone = (text: string) =>
    text.replace(new RegExp(WEIGHT_RANGE, "gi"), " ").match(fixed) ?? [];
  if (standalone(name).length) return true;
  if (!size.endsWith(" kg")) return false;
  const range = normalizedRange(name);
  // A range can describe the pet, with an independent weight for its food.
  return !(
    range !== undefined &&
    size === rule &&
    variants.some(
      (row) =>
        normalizedRange(row.name ?? "") === range &&
        standalone(row.name ?? "").some(
          (value) => normalizeSize(value) === size,
        ),
    )
  );
}

function translatePairs(name: string) {
  return name.replace(
    /\b(\d+)[\s.-]*(?:paare?|par(?:a|i|ova)?)\b/gi,
    (_, count: string) => (count === "1" ? "1 par" : count + " para"),
  );
}

function checkNumbers(
  variants: IStoreRow[],
  answer: IAnswer,
  name: string,
  size: string,
  sourceNumbers: Set<string>,
) {
  const german = variants.some((row) =>
    /\b\d+[\s.-]*paare?\b/i.test(row.name ?? ""),
  );
  if (
    changesPairs(
      variants.map((row) =>
        german ? translatePairs(row.name ?? "") : (row.name ?? ""),
      ),
      german ? translatePairs(name) : name,
      size || answer.size,
    )
  )
    return "pair count";
  if (digits(name).some((number) => !sourceNumbers.has(number)))
    return "invented number";
  if (losesNumber(variants, answer, `${name} ${answer.brand.trim()}`))
    return "lost number";
  return null;
}

/**
 * The automatic checks of the one-time cleanup (#920). Returns why the answer is held, or the name and brand to show.
 * `ruleSize` is our own rules' pack size, "" when they found none.
 */
export function checkAnswer(
  variants: IStoreRow[],
  answer: IAnswer,
  ruleSize: string,
) {
  const size = normalizeSize(answer.size);
  const name = tidyName(answer.name, size);
  const brand = answer.brand.trim();
  const source = variants.flatMap((row) => Object.values(row)).join(" ");
  const sourceNumbers = new Set(digits(source));
  const folded = fold(source);
  const held = (why: string) => ({ held: why }) as const;

  if (fixesWeight(variants, name, size, ruleSize)) return held("weight range");
  if (answer.sure === 1) return held("unsure");
  if (name.length < 3 || name.length > 120) return held("length");
  if (STRANGE_LETTER.test(name + brand)) return held("letters");
  const numberIssue = checkNumbers(variants, answer, name, size, sourceNumbers);
  if (numberIssue) return held(numberIssue);
  if (
    brand &&
    !folded.includes(fold(brand)) &&
    !(brand.match(/[\p{L}\p{N}_]+/gu) ?? []).some(
      (word) => word.length > 3 && folded.includes(fold(word)),
    )
  )
    return held("brand not in text");
  if (COMPANY.test(brand)) return held("brand is a company");
  if (size === "w") {
    if (!variants.some(({ unit }) => /^(kg|kilogram)/i.test(unit ?? "")))
      return held("weighed without kg");
  } else if (size && ruleSize && !sameSize(size, ruleSize)) {
    return held("size differs");
  }
  if (
    hasUnsupportedClaim(
      name,
      variants.map((row) => row.name ?? ""),
    )
  )
    return held("dietary claim");

  return { held: null, name, brand: brand || null } as const;
}
