import { expect, it } from "vitest";

import { applyPatch } from "../../../test/apply-patch.js";

import { makePatch } from "./make-patch.js";

function bytes(length: number, seed: number): Uint8Array {
  let state = seed;

  return Uint8Array.from({ length }, () => {
    state = (state * 48271) % 2147483647;
    return state & 255;
  });
}

function joined(...parts: Uint8Array[]): Uint8Array {
  return new Uint8Array(Buffer.concat(parts));
}

const old = bytes(5_000, 11);
const changed = old.slice();
changed[40] = changed[40]! ^ 1;
changed[4_100] = changed[4_100]! ^ 1;

it.each([
  ["the same file", old],
  ["a few changed bytes", changed],
  [
    "bytes put in and taken out",
    joined(old.subarray(0, 100), bytes(30, 5), old.subarray(120)),
  ],
  [
    "parts in another order",
    joined(old.subarray(3_000), old.subarray(0, 3_000)),
  ],
  ["a file with nothing in common", bytes(300, 99)],
  ["an empty file", new Uint8Array()],
])("rebuilds %s", (_, next) => {
  expect(applyPatch(old, makePatch(old, next))).toEqual(next);
});

it("stays small for small changes", () => {
  expect(makePatch(old, changed).length).toBeLessThan(25);
});
