import {
  exactWords,
  foldText,
  spacedWords,
} from "@/lib/offline/prices/lookup/search-words";

const NEW_LINE = 10;
const TAB = 9;
const MINUS = 45;
const ZERO = 48;

export interface INamedProduct {
  id: number;
  /** The product's main barcode or chain code */
  key: string;
  name: string;
  brand: string | null;
  amount: string | null;
  unit: string | null;
}

export interface INameMatch {
  id: number;
  /** How many of the searched words the name or brand holds whole */
  exact: number;
  /** The length of name and brand, which puts the plain product before its variants */
  length: number;
  /** Read on demand, since most matches are cut before their fields are needed */
  product: () => INamedProduct;
}

export function byName(a: INameMatch, b: INameMatch): number {
  return b.exact - a.exact || a.length - b.length;
}

/** Finds a barcode in a names file by halves, since its lines are in byte order; a map would take far more memory. */
export class NameIndex {
  private readonly starts: Uint32Array;
  private readonly ids: Int32Array;
  private texts?: string[];

  constructor(private readonly content: Uint8Array) {
    let lines = content.length > 0 ? 1 : 0;

    for (const byte of content) if (byte === NEW_LINE) lines += 1;

    this.starts = new Uint32Array(lines);
    this.ids = new Int32Array(lines);

    let at = 0;
    let id = 0;

    for (let line = 0; line < lines; line++) {
      const isDown = content[at] === MINUS;
      let step = 0;

      if (isDown) at += 1;
      for (; content[at] !== TAB; at++) step = step * 10 + content[at] - ZERO;

      id += isDown ? -step : step;
      this.ids[line] = id;
      this.starts[line] = at + 1;
      at = content.indexOf(NEW_LINE, at) + 1 || content.length;
    }
  }

  // Below zero when the line's barcode comes before the asked one.
  private compare(line: number, asked: Uint8Array): number {
    const start = this.starts[line];

    for (let n = 0; n < asked.length; n++) {
      const byte = this.content[start + n] ?? TAB;

      if (byte !== asked[n]) return byte - asked[n];
    }

    const next = this.content[start + asked.length] ?? NEW_LINE;

    return next === TAB || next === NEW_LINE ? 0 : 1;
  }

  private fieldsAt(line: number): string[] {
    const start = this.starts[line];
    const end = this.content.indexOf(NEW_LINE, start);

    return new TextDecoder()
      .decode(this.content.subarray(start, end < 0 ? undefined : end))
      .split("\t");
  }

  find(key: string): INamedProduct | null {
    const asked = new TextEncoder().encode(key);
    let low = 0;
    let high = this.starts.length - 1;

    while (low <= high) {
      const middle = (low + high) >> 1;
      const order = this.compare(middle, asked);

      if (order < 0) low = middle + 1;
      else if (order > 0) high = middle - 1;
      else return this.read(middle);
    }

    return null;
  }

  // Folded once and kept, as every search reads every line; another barcode's line has no name.
  private searchTexts(): string[] {
    this.texts ??= foldText(new TextDecoder().decode(this.content))
      .split("\n")
      .map((line) => {
        const [, , name, brand = ""] = line.split("\t");

        return name ? ` ${spacedWords(`${name} ${brand}`)} ` : "";
      });

    return this.texts;
  }

  /** Every wanted product holding all the words. */
  search(words: string[], isWanted: (id: number) => boolean): INameMatch[] {
    const found: INameMatch[] = [];

    this.searchTexts().forEach((text, line) => {
      const id = this.ids[line];
      if (!text || !isWanted(id)) return;

      const exact = exactWords(text, words);

      if (exact !== null) {
        const product = () => this.read(line)!;

        found.push({ id, exact, length: text.length, product });
      }
    });

    return found;
  }

  private read(line: number): INamedProduct | null {
    const [key, name, brand, amount, unit] = this.fieldsAt(line);

    // Another barcode of a product: its line has no name and points to the main one.
    if (!name) return brand && brand !== key ? this.find(brand) : null;

    return {
      id: this.ids[line],
      key,
      name,
      brand: brand || null,
      amount: amount || null,
      unit: unit || null,
    };
  }
}
