// Mapbox Vector Tile 2.1: a Tile is repeated `layers = 3`, and each Layer carries `name = 1`.
const TILE_LAYERS_FIELD = 3;
const LAYER_NAME_FIELD = 1;

const VARINT = 0;
const FIXED64 = 1;
const LENGTH_DELIMITED = 2;
const FIXED32 = 5;

const MAX_VARINT_BYTES = 10;

interface IProtobufField {
  number: number;
  wireType: number;
  start: number;
  valueStart: number;
  end: number;
}

function readVarint(bytes: Uint8Array, offset: number): [number, number] {
  let value = 0;
  let scale = 1;

  for (let index = 0; index < MAX_VARINT_BYTES; index++) {
    const byte = bytes[offset + index];
    if (byte === undefined) throw new RangeError("Truncated varint");

    value += (byte & 0x7f) * scale;
    scale *= 128;

    if (byte < 0x80) return [value, offset + index + 1];
  }

  throw new RangeError("Varint too long");
}

function valueBounds(
  bytes: Uint8Array,
  wireType: number,
  offset: number,
): [number, number] {
  switch (wireType) {
    case VARINT:
      return [offset, readVarint(bytes, offset)[1]];
    case FIXED64:
      return [offset, offset + 8];
    case LENGTH_DELIMITED: {
      const [length, valueStart] = readVarint(bytes, offset);
      return [valueStart, valueStart + length];
    }
    case FIXED32:
      return [offset, offset + 4];
    default:
      throw new RangeError(`Unsupported wire type ${wireType}`);
  }
}

function* protobufFields(bytes: Uint8Array): Generator<IProtobufField> {
  let offset = 0;

  while (offset < bytes.length) {
    const [key, afterKey] = readVarint(bytes, offset);
    const wireType = key % 8;
    const [valueStart, end] = valueBounds(bytes, wireType, afterKey);

    if (end > bytes.length) throw new RangeError("Field runs past the end");

    yield {
      number: Math.floor(key / 8),
      wireType,
      start: offset,
      valueStart,
      end,
    };
    offset = end;
  }
}

function layerName(layer: Uint8Array): string | undefined {
  for (const field of protobufFields(layer)) {
    if (
      field.number === LAYER_NAME_FIELD &&
      field.wireType === LENGTH_DELIMITED
    ) {
      return new TextDecoder().decode(
        layer.subarray(field.valueStart, field.end),
      );
    }
  }
}

function isDroppedLayer(
  tile: Uint8Array,
  field: IProtobufField,
  keep: ReadonlySet<string>,
): boolean {
  if (
    field.number !== TILE_LAYERS_FIELD ||
    field.wireType !== LENGTH_DELIMITED
  ) {
    return false;
  }

  const name = layerName(tile.subarray(field.valueStart, field.end));

  return name !== undefined && !keep.has(name);
}

/** The tile without the layers `keep` does not name, or undefined when the bytes are not a tile this can read. */
export function keepTileLayers(
  tile: Uint8Array<ArrayBuffer>,
  keep: ReadonlySet<string>,
): Uint8Array<ArrayBuffer> | undefined {
  const kept: Uint8Array[] = [];

  try {
    for (const field of protobufFields(tile)) {
      if (!isDroppedLayer(tile, field, keep)) {
        kept.push(tile.subarray(field.start, field.end));
      }
    }
  } catch {
    return undefined;
  }

  const size = kept.reduce((total, part) => total + part.length, 0);
  if (size === tile.length) return tile;

  const result = new Uint8Array(size);
  let offset = 0;

  for (const part of kept) {
    result.set(part, offset);
    offset += part.length;
  }

  return result;
}
