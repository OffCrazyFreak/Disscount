import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { brotliDecompressSync } from "node:zlib";

import { afterEach, beforeEach, expect, it } from "vitest";

import { applyPatch } from "../../test/apply-patch.js";

import { saveWithChanges } from "./save-with-changes.js";

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "offline-changes-"));
});

afterEach(() => rm(dir, { recursive: true, force: true }));

// Bytes that do not pack, as real prices hardly do.
function day(changed: number): Uint8Array {
  let seed = 7;

  return Uint8Array.from({ length: 5_000 }, (_, at) => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    return at < changed ? at : seed >>> 24;
  });
}

it("writes what changed since each older file, and nothing for one that is gone or the same", async () => {
  const [monday] = await saveWithChanges(dir, day(0), []);
  const [tuesday] = await saveWithChanges(dir, day(20), [monday]);
  const [wednesday] = await saveWithChanges(dir, day(40), [
    monday,
    tuesday,
    tuesday,
    undefined,
    "g".repeat(22),
  ]);
  await saveWithChanges(dir, day(40), [wednesday]);

  const changes = (await readdir(dir)).filter((name) => name.includes("."));

  expect(changes.sort()).toEqual(
    [
      `${tuesday}.${monday}`,
      `${wednesday}.${monday}`,
      `${wednesday}.${tuesday}`,
    ].sort(),
  );
  expect(
    applyPatch(
      day(0),
      brotliDecompressSync(await readFile(join(dir, `${wednesday}.${monday}`))),
    ),
  ).toEqual(day(40));
});

it("leaves out a change nearly as large as the file", async () => {
  const [monday] = await saveWithChanges(dir, day(0), []);
  await saveWithChanges(dir, day(4_500), [monday]);
  await saveWithChanges(dir, new Uint8Array(3), [monday]);

  expect((await readdir(dir)).filter((name) => name.includes("."))).toEqual([
    expect.stringContaining(monday),
  ]);
});
