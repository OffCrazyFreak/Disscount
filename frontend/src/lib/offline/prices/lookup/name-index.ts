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

/** Finds a barcode in a names file by halves, as its lines are in byte order; making a map of them takes far more memory. */
export class NameIndex {
  private readonly starts: Uint32Array;
  private readonly ids: Int32Array;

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
