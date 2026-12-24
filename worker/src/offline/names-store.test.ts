import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type pg from "pg";
import { afterEach, beforeEach, expect, it } from "vitest";

import type { IManifest } from "./manifest.js";
import { saveAllNames } from "./names-store.js";

let dir: string;

beforeEach(async () => {
  links = [];
  dir = await mkdtemp(join(tmpdir(), "offline-names-"));
});

afterEach(() => rm(dir, { recursive: true, force: true }));

let links: { id: number; others: string }[] = [];

// Names every product after its id.
const pool = {
  query: async (_: string, values?: [number[]]) => ({
    rows: values
      ? values[0].map((id) => ({ id, key: String(id), name: `P${id}` }))
      : links,
  }),
} as unknown as pg.Pool;

const NORTH = Int32Array.from([1, 2]);
const SOUTH = Int32Array.from([3]);

function day(date: string) {
  return new Date(`${date}T10:00:00Z`);
}

async function writeOn(
  date: string,
  soldIn: Record<string, Int32Array>,
  last: IManifest | null,
) {
  const saved = await saveAllNames(
    { pool, dir, now: day(date) },
    new Map(Object.entries(soldIn)),
    last,
    last ? [last] : [],
  );

  return {
    ...saved,
    manifest: { names: saved.names, squares: {} } as unknown as IManifest,
  };
}

it("keeps a square's names when it had no prices for a day", async () => {
  const first = await writeOn("2026-12-01", { NORTH, SOUTH }, null);
  const second = await writeOn("2026-12-02", { NORTH }, first.manifest);
  const third = await writeOn("2026-12-03", { NORTH, SOUTH }, second.manifest);

  expect(first.squares.get("SOUTH")).not.toBeNull();
  expect(third.squares.get("SOUTH")).toEqual(first.squares.get("SOUTH"));
  expect(third.names.recent).toBeNull();
});

it("puts new products in the small file, and starts anew after a week or a damaged note", async () => {
  const first = await writeOn("2026-12-01", { NORTH }, null);
  const grown = { NORTH: Int32Array.from([1, 2, 9]) };
  const second = await writeOn("2026-12-02", grown, first.manifest);

  expect(second.names.recent).not.toBeNull();
  expect(second.squares).toEqual(first.squares);

  const later = await writeOn("2026-12-08", grown, second.manifest);
  expect(later.names.recent).toBeNull();
  expect(later.squares).not.toEqual(first.squares);

  await writeFile(join(dir, "names-groups.json"), "{ half");
  const mended = await writeOn("2026-12-09", grown, later.manifest);
  expect(mended.names.writtenAt).toBe(day("2026-12-09").toISOString());
});

it("names a product again when its barcodes changed", async () => {
  const first = await writeOn("2026-12-01", { NORTH }, null);

  links = [{ id: 2, others: "99" }];
  const second = await writeOn("2026-12-02", { NORTH }, first.manifest);

  expect(second.names.recent).not.toBeNull();
  expect(second.squares).toEqual(first.squares);
});

it("writes names anew when the last set was never published", async () => {
  const first = await writeOn("2026-12-01", { NORTH }, null);
  await writeOn("2026-12-09", { NORTH }, first.manifest);
  const retried = await writeOn("2026-12-10", { NORTH }, first.manifest);

  expect(retried.names.writtenAt).toBe(day("2026-12-10").toISOString());
});
