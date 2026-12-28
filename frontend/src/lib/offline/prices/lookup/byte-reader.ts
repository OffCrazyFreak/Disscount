/** Reads what the worker's ByteWriter wrote: numbers of as many bytes as they need, and raw runs. */
export class ByteReader {
  constructor(
    private readonly bytes: Uint8Array,
    private at = 0,
  ) {}

  fork(): ByteReader {
    return new ByteReader(this.bytes, this.at);
  }

  whole(): number {
    let value = 0;
    let scale = 1;
    let byte: number;

    do {
      byte = this.bytes[this.at++];
      value += (byte & 127) * scale;
      scale *= 128;
    } while (byte > 127);

    return value;
  }

  signed(): number {
    return unfoldSign(this.whole());
  }

  wholes(count: number): Int32Array {
    const values = new Int32Array(count);

    for (let n = 0; n < count; n++) values[n] = this.whole();

    return values;
  }

  /** Numbers written as steps from the one before. */
  steps(count: number): Int32Array {
    const values = this.wholes(count);

    for (let n = 1; n < count; n++) values[n] += values[n - 1];

    return values;
  }

  skip(count: number) {
    for (let left = count; left > 0; left--) {
      while (this.bytes[this.at++] > 127);
    }
  }

  raw(count: number): Uint8Array {
    return this.bytes.subarray(this.at, (this.at += count));
  }
}

export function unfoldSign(folded: number): number {
  return folded % 2 === 1 ? -(folded + 1) / 2 : folded / 2;
}
