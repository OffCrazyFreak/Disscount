/** Bytes that grow as they are written; small numbers take one byte, larger ones as many as they need (LEB128). */
export class ByteWriter {
  private bytes = new Uint8Array(1024);
  private length = 0;

  private reserve(extra: number) {
    if (this.length + extra <= this.bytes.length) return;

    const grown = new Uint8Array(
      Math.max(this.bytes.length * 2, this.length + extra),
    );

    grown.set(this.bytes.subarray(0, this.length));
    this.bytes = grown;
  }

  whole(value: number) {
    this.reserve(5);

    let rest = value;

    while (rest > 127) {
      this.bytes[this.length++] = (rest & 127) | 128;
      rest >>>= 7;
    }
    this.bytes[this.length++] = rest;
  }

  signed(value: number) {
    this.whole(foldSign(value));
  }

  raw(bytes: Uint8Array) {
    this.reserve(bytes.length);
    this.bytes.set(bytes, this.length);
    this.length += bytes.length;
  }

  done(): Uint8Array {
    return this.bytes.slice(0, this.length);
  }
}

/** Zigzag: 0, -1, 1, -2 become 0, 1, 2, 3, so a small step down stays as short as a small step up. */
export function foldSign(value: number): number {
  return value >= 0 ? value * 2 : -value * 2 - 1;
}
