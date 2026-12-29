const FROM = "čćđšžäöüßéèêëáàâíìîóòôúùûñ";
const TO = "ccdszaouseeeeaaaiiiooouuun";

// Lower case without diacritics, as the backend folds a query (pingai.price.search.SearchFolding).
export function foldSql(column: string): string {
  return `translate(lower(${column}), '${FROM}', '${TO}')`;
}

/** The same folding in TypeScript, words one space apart. */
export function foldText(text: string): string {
  const folded = [...text.toLowerCase()]
    .map((c) => (FROM.includes(c) ? TO[FROM.indexOf(c)] : c))
    .join("");

  return folded
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .join(" ");
}

// Expand literal letters only. PostgreSQL character classes and regex operators must stay intact.
export function accentedPattern(pattern: string) {
  return pattern.replace(/\[\[:space:\]-\]|\[.*?\]|[a-z]/g, (part) => {
    if (part === "[zs]") return "[zsžšß]";
    if (part.length !== 1) return part;
    const alternatives = [...FROM].filter((_, i) => TO[i] === part).join("");
    return alternatives ? `[${part}${alternatives}]` : part;
  });
}
