import { foldText } from "../../search/fold.js";

export const PAIRS = "[0-9]+ *(?:par(?:a|i|ova)?)";
export const SHORT_PAIRS = "[0-9]+ *p";
export const HOSIERY =
  "carap[a-z]*|dokoljen[a-z]*|stopalic[a-z]*|hulahop[a-z]*|nazuvic[a-z]*|footie|quarter cushioned|sock(?:s|en?)?";
export const PIECES = String.raw`(?:[0-9]+ *kom(?:ada?)?|(?<!v\.)[0-9]+ */ *1)`;

const family = new RegExp(`\\b(?:${HOSIERY})\\b`);
const pieces = new RegExp(`\\b${PIECES}\\b`, "i");

function counts(text: string, shorthand: boolean) {
  const pattern = shorthand ? `${PAIRS}|${SHORT_PAIRS}` : PAIRS;
  return new Set(
    [...text.matchAll(new RegExp(`\\b(?:${pattern})\\b`, "g"))].map(([value]) =>
      value.replaceAll(" ", ""),
    ),
  );
}

export function hasPairCount(name: string) {
  if (!/[0-9]\s*p/i.test(name)) return false;
  const text = foldText(name);
  return counts(text, family.test(text)).size > 0;
}

export function changesPairs(originals: string[], title: string, size: string) {
  const raw = originals.map(foldText);
  const shown = foldText(title);
  const shorthand = family.test(shown) || raw.some((name) => family.test(name));
  const kept = counts(shown, shorthand);
  const source = new Set(raw.flatMap((name) => [...counts(name, shorthand)]));
  if (!source.size && !kept.size) return false;

  return (
    source.size !== kept.size ||
    [...source].some((value) => !kept.has(value)) ||
    pieces.test(title) ||
    pieces.test(size)
  );
}
