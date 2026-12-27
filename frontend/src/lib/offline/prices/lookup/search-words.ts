import { normalizeForSearch } from "@/utils/format/strings";

const BETWEEN_WORDS = /[^a-z0-9]+/g;
const NOT_ASCII = /[^\x00-\x7f]/g;

const folds = new Map<string, string>();

function foldLetter(letter: string): string {
  let folded = folds.get(letter);

  if (folded === undefined) {
    folds.set(letter, (folded = normalizeForSearch(letter)));
  }

  return folded;
}

// Letter by letter, as folding a whole names file at once takes twice as long.
export function foldText(text: string): string {
  return text.toLowerCase().replace(NOT_ASCII, foldLetter);
}

export function spacedWords(folded: string): string {
  return folded.replace(BETWEEN_WORDS, " ").trim();
}

export function searchWords(text: string): string[] {
  return spacedWords(foldText(text)).split(" ").filter(Boolean);
}

// Croatian changes a word's ending with its case (mlijeka, mlijekom), but a longer tail is another word.
function otherCase(word: string): RegExp | null {
  return word.length > 3 && /[aeiou]$/.test(word)
    ? new RegExp(` ${word.slice(0, -1)}[a-z]{0,2} `)
    : null;
}

/** How many of the words the text holds whole, or null when one does not even start a word of it. */
export function exactWords(text: string, words: string[]): number | null {
  let exact = 0;

  for (const word of words) {
    if (text.includes(` ${word} `)) exact += 1;
    else if (!text.includes(` ${word}`) && !otherCase(word)?.test(text)) {
      return null;
    }
  }

  return exact;
}
