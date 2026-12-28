import { searchWords } from "@/lib/offline/prices/lookup/search-words";

// A chain's own code (konzum:123) is looked up as written, and the backend folds "ß" to one "s".
const AS_TYPED = /[:ß]/;

/** One spelling for "Šećer", "šećer" and "secer", which find the same, so Cloudflare keeps one answer for all. */
export function searchSpelling(query: string): string {
  if (AS_TYPED.test(query)) return query;

  return searchWords(query).join(" ") || query;
}
