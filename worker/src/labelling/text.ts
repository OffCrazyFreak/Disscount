// Python's whitespace (str.isspace and re's \s), which differs from JavaScript's \s: the model was trained in Python.
const SPACE =
  "\\t\\n\\v\\f\\r\\x1c-\\x1f \\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000";

// Python's \w for str patterns; JavaScript's \w is ASCII only and would split "čokolada".
const WORD = "[\\p{L}\\p{N}_]";

const UNIT = new RegExp(
  `(?<!${WORD})\\p{Nd}+([.,]\\p{Nd}+)?[${SPACE}]*(x[${SPACE}]*\\p{Nd}+([.,]\\p{Nd}+)?[${SPACE}]*)?` +
    `(kg|g|gr|mg|l|ml|cl|dl|cm|mm|m|kom|pak|tab|kaps|pcs|w)(?!${WORD})`,
  "gu",
);

export const PY_SPACE_RUN = new RegExp(`[${SPACE}]+`, "u");

export interface IProductRow {
  names: string[];
  brand: string | null;
  chainCategories: (string | null)[] | null;
  chains: string | null;
}

function isCombining(codePoint: number, combining: [number, number][]) {
  let low = 0;
  let high = combining.length - 1;

  while (low <= high) {
    const middle = (low + high) >> 1;
    const [start, end] = combining[middle]!;

    if (codePoint < start) high = middle - 1;
    else if (codePoint > end) low = middle + 1;
    else return true;
  }

  return false;
}

/** The training script's `fold`: lowercase, NFKD, then drop every character with a non-zero combining class. */
function fold(text: string | null, combining: [number, number][]) {
  let folded = "";

  for (const char of (text ?? "").toLowerCase().normalize("NFKD")) {
    if (!isCombining(char.codePointAt(0)!, combining)) folded += char;
  }

  return folded;
}

/**
 * The text the model reads for a product, exactly as the training script's `row_text` builds it: up to five names with
 * sizes such as "500 g" replaced by a unit word, the brand, the chains' categories and one word per chain.
 */
export function productText(row: IProductRow, combining: [number, number][]) {
  const names = row.names
    .slice(0, 5)
    .map((name) => fold(name, combining))
    .join(" ")
    .replace(UNIT, (...match: string[]) => ` u_${match[4]} `);
  const categories = (row.chainCategories ?? [])
    .filter((category) => category)
    .map((category) => fold(category, combining))
    .join(" ");
  const chains = (row.chains ?? "")
    .split(",")
    .filter((chain) => chain)
    .map((chain) => `ch_${chain}`)
    .join(" ");

  return [names, fold(row.brand, combining), categories, chains].join(" ");
}
