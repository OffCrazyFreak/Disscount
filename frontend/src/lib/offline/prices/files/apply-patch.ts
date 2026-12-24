import {
  ByteReader,
  unfoldSign,
} from "@/lib/offline/prices/lookup/byte-reader";

/** Today's file from yesterday's and what changed (worker/src/offline/format/make-patch.ts). */
export function applyPatch(old: Uint8Array, patch: Uint8Array) {
  const file = new ByteReader(patch);
  const next = new Uint8Array(file.whole());
  const steps = file.whole();
  const freshLengths = file.wholes(steps);
  const copyLengths = file.wholes(steps);
  const jumps = file.wholes(steps);
  let at = 0;
  let oldAt = 0;

  // The new bytes stand last, in the order they are needed.
  for (let n = 0; n < steps; n++) {
    next.set(file.raw(freshLengths[n]), at);
    at += freshLengths[n];

    const from = oldAt + freshLengths[n] + unfoldSign(jumps[n]);
    next.set(old.subarray(from, from + copyLengths[n]), at);
    at += copyLengths[n];
    oldAt = from + copyLengths[n];
  }

  next.set(file.raw(next.length - at), at);

  return next;
}
