import { searchWords } from "@/lib/offline/prices/lookup/search-words";

// The backend's SearchFolding letters but "ß", which it turns into one "s". It splits a word at any other letter.
const FOLDED_ALIKE = "čćđšžäöüéèêëáàâíìîóòôúùûñ";

// A chain's own code (konzum:123) is looked up as written.
const AS_TYPED = new RegExp(`:|[^\\x00-\\x7f${FOLDED_ALIKE}]`, "iu");

/** One spelling for "Šećer", "šećer" and "secer", which find the same, so Cloudflare keeps one answer for all. */
export function searchSpelling(query: string): string {
  if (AS_TYPED.test(query)) return query;

  return searchWords(query).join(" ") || query;
}
