import { TAXONOMY } from "../../catalogue/taxonomy.js";
import { foldText } from "../fold.js";
import { EVERYDAY_WORDS } from "./everyday-words.js";

// One word of every type before the second word of any, so a run that is cut short still covers every kind of product.
function typeWords(): string[] {
  const types = TAXONOMY.aisles.flatMap(({ types }) => types);
  const longest = Math.max(...types.map(({ termsHr }) => termsHr.length));

  return Array.from({ length: longest }, (_, position) =>
    types.flatMap(({ termsHr }) => termsHr[position] ?? []),
  ).flat();
}

const everyday = new Set(EVERYDAY_WORDS.map(foldText));

/** How many of the likely searches are everyday words, which come first. */
export const EVERYDAY_SEARCHES = everyday.size;

/** In the one spelling the web app sends (search-spelling.ts). */
export const LIKELY_SEARCHES = [
  ...new Set([...everyday, ...typeWords().map(foldText)]),
].filter(Boolean);
