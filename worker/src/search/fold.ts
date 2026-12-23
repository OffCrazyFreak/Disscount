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
