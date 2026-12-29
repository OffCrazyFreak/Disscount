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

const ESTIMATE_BEFORE =
  /(?<!\p{L})(?:cca|ca\.|cirka|circa|(?<!za\s)oko|prosje[čc]no|pribl(?:i[žz]no)?)\.?[,\s(]*$/iu;
const ESTIMATE_AFTER = /^\s*(?:cca|ca\.|cirka|circa)(?!\p{L})/iu;

function isEstimate(name: string, found: string, offset: number) {
  const before = name.slice(0, offset + found.search(/\d/));
  const after = name.slice(offset + found.length);
  const lowerCaseCa = /(?<!\p{L})ca[,\s(]*$/u.test(before);
  return (
    lowerCaseCa || ESTIMATE_BEFORE.test(before) || ESTIMATE_AFTER.test(after)
  );
}

// The pack size is shown beside the name, so the same size is taken out of it.
function withoutSize(name: string, size: string) {
  let out = name;

  if (/ (kg|l)$/.test(size)) {
    out = name.replace(SIZE_IN_NAME, (found: string, offset: number) => {
      const amount = found.replace(/^[,\s(]+|\)$/g, "");
      if (normalizeSize(amount) !== size) return found;

      return isEstimate(name, found, offset) ? found : "";
    });
  }

  if (size.endsWith(" kom")) {
    out = out.replace(
      COUNT_IN_NAME,
      (found: string, count: string, offset: number) =>
        count === size.split(" ")[0] && !isEstimate(name, found, offset)
          ? ""
          : found,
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
