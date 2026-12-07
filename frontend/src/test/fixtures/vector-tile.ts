const VARINT = 0;
const LENGTH_DELIMITED = 2;
const FIXED32 = 5;

function concat(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const result = new Uint8Array(
    parts.reduce((sum, part) => sum + part.length, 0),
  );
  let offset = 0;

  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }

  return result;
}

function varint(value: number): Uint8Array<ArrayBuffer> {
  const bytes: number[] = [];

  while (value >= 0x80) {
    bytes.push((value % 0x80) | 0x80);
    value = Math.floor(value / 0x80);
  }
  bytes.push(value);

  return Uint8Array.from(bytes);
}

function key(field: number, wireType: number): Uint8Array<ArrayBuffer> {
  return varint(field * 8 + wireType);
}

export function bytesField(
  field: number,
  value: Uint8Array,
): Uint8Array<ArrayBuffer> {
  return concat([key(field, LENGTH_DELIMITED), varint(value.length), value]);
}

export function varintField(
  field: number,
  value: number,
): Uint8Array<ArrayBuffer> {
  return concat([key(field, VARINT), varint(value)]);
}

export function fixed32Field(
  field: number,
  value: number,
): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, value, true);

  return concat([key(field, FIXED32), bytes]);
}

/** A Layer with a name, an extent and `featureBytes` of feature data so its size can be set. */
export function layer(name: string, featureBytes = 4): Uint8Array<ArrayBuffer> {
  return bytesField(
    3,
    concat([
      varintField(15, 2),
      bytesField(1, new TextEncoder().encode(name)),
      bytesField(2, new Uint8Array(featureBytes).fill(7)),
      varintField(5, 4096),
    ]),
  );
}

export function tile(...fields: Uint8Array[]): Uint8Array<ArrayBuffer> {
  return concat(fields);
}
