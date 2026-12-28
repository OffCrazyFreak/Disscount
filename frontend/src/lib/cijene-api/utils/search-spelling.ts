import { searchWords } from "@/lib/offline/prices/lookup/search-words";

// The backend refuses a longer query; the words past that rarely change the top matches.
const MAX_QUERY_LENGTH = 100;

// The backend's SearchFolding letters but "ß", which it turns into one "s". It splits a word at any other letter.
const FOLDED_ALIKE = "čćđšžäöüéèêëáàâíìîóòôúùûñ";

// A chain's own code (konzum:123) is looked up as written.
const AS_TYPED = new RegExp(`:|[^\\x00-\\x7f${FOLDED_ALIKE}]`, "iu");

/** One spelling for "Šećer", "šećer" and "secer", which find the same, so Cloudflare keeps one answer for all. */
export function searchSpelling(typed: string): string {
  const query = typed.slice(0, MAX_QUERY_LENGTH);
  // Removing separators can turn an item code into a size, or change a diaper size or dairy percentage.
  if (AS_TYPED.test(query) || (/\d/u.test(query) && /[.,%+*_/-]/u.test(query)))
    return query;

  const spelling = searchWords(query).join(" ");

  // Only an all-digit original can be a barcode in SearchQuery.parse.
  return /^\d{8,50}$/.test(spelling) ? query : spelling || query;
}
