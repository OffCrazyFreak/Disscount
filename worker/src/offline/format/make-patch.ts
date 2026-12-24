import { ByteWriter } from "./byte-writer.js";

// Shorter runs cost as much to describe as to send.
const MIN_COPY = 5;

// A run found anywhere else in the old file also needs its place, so it must be longer to pay off.
const MIN_MOVED_COPY = 12;

const TABLE_BITS = 20;

function hashAt(bytes: Uint8Array, at: number): number {
  let hash = 0;

  for (let n = 0; n < MIN_MOVED_COPY; n++) {
    hash = (Math.imul(hash, 31) + bytes[at + n]!) | 0;
  }

  return Math.imul(hash, 0x9e3779b1) >>> (32 - TABLE_BITS);
}

// Where each run of the old file starts, one more than the place so zero means none.
function indexRuns(old: Uint8Array): Int32Array {
  const table = new Int32Array(1 << TABLE_BITS);

  for (let at = old.length - MIN_MOVED_COPY; at >= 0; at--) {
    table[hashAt(old, at)] = at + 1;
  }

  return table;
}

function matchLength(
  old: Uint8Array,
  from: number,
  next: Uint8Array,
  at: number,
): number {
  let length = 0;

  while (
    from + length < old.length &&
    at + length < next.length &&
    old[from + length] === next[at + length]
  ) {
    length += 1;
  }

  return length;
}

/**
 * What turns yesterday's file into today's: runs of new bytes, each followed by a run copied from the old file. A
 * changed price mostly keeps its place, so after new bytes the copy is expected to go on just as far along. The four
 * kinds of numbers stand apart, which packs best.
 */
export function makePatch(old: Uint8Array, next: Uint8Array): Uint8Array {
  const table = indexRuns(old);
  const freshLengths = new ByteWriter();
  const copyLengths = new ByteWriter();
  const jumps = new ByteWriter();
  const fresh = new ByteWriter();
  let steps = 0;
  let oldAt = 0;
  let freshFrom = 0;
  let at = 0;

  while (at < next.length) {
    const expected = oldAt + (at - freshFrom);
    let from = expected;
    let length = matchLength(old, expected, next, at);

    if (length < MIN_COPY && at + MIN_MOVED_COPY <= next.length) {
      from = table[hashAt(next, at)]! - 1;
      length = from < 0 ? 0 : matchLength(old, from, next, at);

      if (length < MIN_MOVED_COPY) length = 0;
    }

    if (length < MIN_COPY) {
      at += 1;
      continue;
    }

    freshLengths.whole(at - freshFrom);
    fresh.raw(next.subarray(freshFrom, at));
    copyLengths.whole(length);
    jumps.signed(from - expected);
    steps += 1;
    at += length;
    oldAt = from + length;
    freshFrom = at;
  }

  const out = new ByteWriter();

  out.whole(next.length);
  out.whole(steps);
  out.raw(freshLengths.done());
  out.raw(copyLengths.done());
  out.raw(jumps.done());
  out.raw(fresh.done());
  // The bytes after the last copy need no length.
  out.raw(next.subarray(freshFrom));

  return out.done();
}
