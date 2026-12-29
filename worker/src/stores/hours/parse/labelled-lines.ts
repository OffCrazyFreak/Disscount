import { plainText } from "./hours-text.js";

/** A line counts only when its value starts with a time or closed word, so "Adresa: …" and "Telefon: …" are skipped. */
export function labelledLines(html: string): [string, string][] {
  return html
    .split(/<br\s*\/?>|<\/p>|<\/div>|\r?\n|\|/i)
    .map(plainText)
    .flatMap((line): [string, string][] => {
      const match =
        /^([\p{L}., \-\u2013]+?)\s*(?::\s*|\s+)(\d.*|zatvoreno|closed|ne ?radi\w*|neradn\w*)$/iu.exec(
          line,
        );

      return match ? [[match[1]!, match[2]!]] : [];
    });
}
