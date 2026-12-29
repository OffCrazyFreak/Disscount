import { foldText } from "../../search/fold.js";

export const PAIRS = String.raw`[0-9]+[\s.-]*(?:par(?:a|i|ova)?)`;
export const SHORT_PAIRS = String.raw`[0-9]+\s*p`;
export const HOSIERY =
  "carap[a-z]*|dokoljen[a-z]*|stopalic[a-z]*|hulahop[a-z]*|nazuvic[a-z]*|footie|quarter cushioned|sock(?:s|en?)?";
export const CLOTHING_SIZE = String.raw`(?:v\.\s*[0-9]+/[0-9]+|[0-9]{2,}/[0-9]{2,})`;
export const PIECES = String.raw`(?:[0-9]+ *kom(?:ada?)?|(?<!v\.\s*)[0-9]+ */ *1)`;

const family = new RegExp(`\\b(?:${HOSIERY})\\b`);
const pieces = new RegExp(`\\b${PIECES}\\b`, "i");

function counts(text: string, shorthand: boolean) {
  const pattern = shorthand ? `${PAIRS}|${SHORT_PAIRS}` : PAIRS;
  return new Set(
    [
      ...text.toLowerCase().matchAll(new RegExp(`\\b(?:${pattern})\\b`, "g")),
    ].map(([value]) => value.replace(/[\s.-]/g, "")),
  );
}

export function hasPairCount(name: string) {
  if (!/[0-9][^a-z0-9|]*p/i.test(name)) return false;
  const text = foldText(name);
  return counts(name, family.test(text)).size > 0;
}

function changesClothingSize(originals: string[], title: string) {
  const source = originals.join(" | ");
  if (!/\bv\.\s*\d+\/\d+/i.test(source + " | " + title)) return false;
  const clothing = new RegExp(`\\b${CLOTHING_SIZE}\\b`, "g");
  const sizes = (text: string) =>
    new Set(
      (text.toLowerCase().match(clothing) ?? []).map((value) =>
        value.replace(/\s/g, "").replace(/^v\.(?=\d{2,}\/\d{2,}$)/, ""),
      ),
    );
  const originalSizes = sizes(source);
  const shownSizes = sizes(title);
  return (
    originalSizes.size !== shownSizes.size ||
    [...originalSizes].some((value) => !shownSizes.has(value))
  );
}

// Compare complete ranges before extracting counts so 1-2 Paar cannot become 2 para.
function translatedCounts(text: string, shorthand: boolean) {
  const end = shorthand ? String.raw`(?:${PAIRS}|${SHORT_PAIRS})` : PAIRS;
  const pattern = new RegExp(
    String.raw`\b(?:\d+\s*(?:[-\u2013\u2014]|do|bis)\s*)?(?:\d+[\s.-]*paare?|${end})\b`,
    "gi",
  );
  return new Set(
    [...text.matchAll(pattern)].map(([value]) =>
      value.match(/\d+/g)!.join("-"),
    ),
  );
}

export function changesPairs(originals: string[], title: string, size: string) {
  if (changesClothingSize(originals, title)) return true;
  const raw = originals.map(foldText);
  const shown = foldText(title);
  const shorthand = family.test(shown) || raw.some((name) => family.test(name));
  const compare = originals.some((name) => /\b\d+[\s.-]*paare?\b/i.test(name))
    ? translatedCounts
    : counts;
  const kept = compare(title, shorthand);
  const source = new Set(
    originals.flatMap((name) => [...compare(name, shorthand)]),
  );
  if (!source.size && !kept.size) return false;

  return (
    source.size !== kept.size ||
    [...source].some((value) => !kept.has(value)) ||
    pieces.test(title) ||
    pieces.test(size)
  );
}
