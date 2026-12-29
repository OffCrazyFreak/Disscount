// As the phone does it (frontend/src/lib/offline/prices/files/apply-patch.ts), written here step by step.
export function applyPatch(old: Uint8Array, patch: Uint8Array): Uint8Array {
  let at = 0;

  function whole() {
    let value = 0;

    for (let shift = 1; ; shift *= 128) {
      const byte = patch[at++]!;

      value += (byte & 127) * shift;
      if (byte < 128) return value;
    }
  }

  const length = whole();
  const steps = whole();
  const [fresh, copies, jumps] = Array.from({ length: 3 }, () =>
    Array.from({ length: steps }, whole),
  ) as [number[], number[], number[]];
  const out: Uint8Array[] = [];
  let oldAt = 0;

  for (let n = 0; n < steps; n++) {
    out.push(patch.subarray(at, (at += fresh[n]!)));

    const folded = jumps[n]!;
    const from =
      oldAt + fresh[n]! + (folded % 2 ? -(folded + 1) / 2 : folded / 2);

    out.push(old.subarray(from, (oldAt = from + copies[n]!)));
  }
  out.push(patch.subarray(at));

  const next = new Uint8Array(Buffer.concat(out));
  if (next.length !== length) throw new Error("the patch is incomplete");

  return next;
}
