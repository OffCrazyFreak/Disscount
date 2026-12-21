// Chains mark items with a leading `*`, `+%` or Vrutak's `N-`, and add wholesale pack codes such as `-6/1-`, `(12)`,
// `(780/PAL)`, `720PAL`, `#6`, `*BD`, `_D`, lot numbers and article numbers; none of them name the product.
const LEADING_MARKERS = /^(?:\*+|\+%|N-)\s*/;
const PACK_CODES = [
  /\s*-\s*\d+\s*\/\s*\d+\s*-?/g,
  /\s*\(\s*\d+(?:\s*\/\s*[A-Z]+)?\s*\)\s*\*?/g,
  /\s\d+\s*PAL\b/g,
  /\s*LOT:\S+/g,
  /\s#\d+\b/g,
  /\s\*[A-Z]{1,3}$/,
  /_[A-Z]$/,
  /\s\d{5,}$/,
  /\s*\*+\s*$/,
];

// Kept in capitals when a shouting name is lowercased; "LED" is left out, since it also means ice.
const ACRONYMS = new Set([
  "EDP",
  "EDT",
  "UHT",
  "XXL",
  "XL",
  "XS",
  "USB",
  "PVC",
  "SPF",
  "WC",
  "TV",
  "DVD",
  "HDMI",
  "HDPE",
  "LCD",
]);

// A lone capital is a size or vitamin (M, L, C), except the Croatian one-letter words.
const SIZE_LETTER = /^[B-HJLMNP-RTV-Y]$/;

const UPPER_SHARE = 0.8;

function upperShare(text: string): number {
  const letters = [...text].filter(
    (ch) => ch.toLowerCase() !== ch.toUpperCase(),
  );
  const upper = letters.filter((ch) => ch === ch.toUpperCase());

  return letters.length === 0 ? 0 : upper.length / letters.length;
}

function capitalize(word: string): string {
  return word.charAt(0).toLocaleUpperCase("hr") + word.slice(1);
}

function lowerWord(word: string, brandWords: Set<string>): string {
  const bare = word.replace(/[^\p{L}\p{N}-]/gu, "");

  if (ACRONYMS.has(bare) || SIZE_LETTER.test(bare)) return word;
  // A token mixing letters and digits other than a size, such as T-400 or SK6, is a model code.
  if (
    /\d/.test(bare) &&
    !/^\d+(?:[xX×]\d+)?(?:[.,]\d+)?\p{L}{0,2}$/u.test(bare)
  )
    return word;

  const lower = word.toLocaleLowerCase("hr");

  return brandWords.has(bare.toLocaleLowerCase("hr"))
    ? capitalize(lower)
    : lower;
}

function sentenceCase(name: string, brand: string | null): string {
  const brandWords = new Set(
    (brand ?? "")
      .toLocaleLowerCase("hr")
      .split(/[^\p{L}\p{N}]+/u)
      .filter((word) => word.length > 2),
  );
  // A lone L, G or M after a number is its unit, as in "1 L".
  const words = name
    .split(" ")
    .map((word, i, all) =>
      /^[LGM]$/.test(word) && /\d$/.test(all[i - 1] ?? "")
        ? word.toLowerCase()
        : lowerWord(word, brandWords),
    );

  return capitalize(words.join(" "));
}

/** A chain's product name without its markers and pack codes, sentence-cased when over 80% of its letters are capitals. */
export function cleanName(raw: string, brand: string | null = null): string {
  let name = raw.replace(/\s+/g, " ").trim().replace(LEADING_MARKERS, "");

  for (const code of PACK_CODES) name = name.replace(code, " ");
  name = name
    .replace(/\s+/g, " ")
    .replace(/\s+,/g, ",")
    .trim()
    .replace(/,$/, "");

  if (name === "") return raw.trim();

  return upperShare(name) > UPPER_SHARE ? sentenceCase(name, brand) : name;
}
