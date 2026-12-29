const UNITS: Record<string, [string, number]> = {
  g: ["kg", 0.001],
  gr: ["kg", 0.001],
  kg: ["kg", 1],
  ml: ["l", 0.001],
  cl: ["l", 0.01],
  dl: ["l", 0.1],
  l: ["l", 1],
  kom: ["kom", 1],
  m: ["m", 1],
};

/** "330 ml" is "0.33 l"; "w" is sold by weight and "" is no size. */
export function normalizeSize(size: string) {
  const text = size.trim().toLowerCase().replaceAll(",", ".");

  if (["", "w", "-"].includes(text)) return text;

  const match = /^(?:(\d+)\s*[x×]\s*)?(\d*\.?\d+)\s*([a-z]+)$/.exec(text);
  const unit = match && UNITS[match[3]!];

  if (!match || !unit) return "";

  const amount = Number(match[1] ?? 1) * Number(match[2]) * unit[1];

  return `${Number(amount.toFixed(6))} ${unit[0]}`;
}

const SIZE_IN_NAME =
  /[,\s]*\(?(?:\d+\s*[x×]\s*)?\d+(?:[.,]\d+)?\s*(?:g|kg|ml|l|dl)\)?(?=$|[,\s])/gi;
const COUNT_IN_NAME = /[,\s]*\b(\d+)\s*(?:\/\s*1|kom(?:ada)?)\b/g;

// The pack size is shown beside the name, so the same size is taken out of it.
function withoutSize(name: string, size: string) {
  let out = name;

  if (/ (kg|l)$/.test(size)) {
    for (const [found] of name.matchAll(SIZE_IN_NAME)) {
      if (normalizeSize(found.replace(/^[,\s(]+|\)$/g, "")) === size)
        out = out.replace(found, "");
    }
  }

  if (size.endsWith(" kom")) {
    out = out.replace(COUNT_IN_NAME, (found, count: string) =>
      count === size.split(" ")[0] ? "" : found,
    );
  }

  return out
    .replace(/\(\s*\)/g, "")
    .replace(/\s+/g, " ")
    .replace(/^[ ,-]+|[ ,-]+$/g, "");
}

export function tidyName(name: string, size: string) {
  const tidied = withoutSize(name, size)
    .replace(/(?<=\d)[–—](?=\d)/g, "-")
    .replace(/\s*[–—]\s*/g, ", ")
    .replace(/(?<=\d)\s*%/g, " %")
    .replace(/(?<=\d)\.(?=\d+\s*(?:%|l\b|kg|cm|mm|m\b|g\b|ml))/g, ",")
    .replace(/\s+([,;])/g, "$1")
    .replace(/\s+/g, " ")
    .replace(/^[ ,;]+|[ ,;]+$/g, "");

  return /^\p{Ll}/u.test(tidied) && !/^[a-z][A-Z]/.test(tidied)
    ? tidied.charAt(0).toUpperCase() + tidied.slice(1)
    : tidied;
}
