import { readFile } from "node:fs/promises";
import { join } from "node:path";

import type pg from "pg";
import { z } from "zod";

import { replaceFile } from "./file-store.js";
import type { FileEntry, IManifest } from "./manifest.js";
import {
  groupNames,
  missingNames,
  namesFile,
  otherBarcodes,
  relinked,
  type INameGroups,
} from "./names.js";
import { saveWithChanges } from "./save-with-changes.js";

// Which names the week's files hold; the gateway serves only the manifest and files named by a hash.
const GROUPS = "names-groups.json";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

const weekSchema = z.object({
  /** The names it belongs to; a set that was never published is written anew */
  writtenAt: z.string(),
  shared: z.array(z.number()),
  /** Each square's file is kept here too, since a square without prices for a day is missing from that day's list */
  squares: z.array(
    z.tuple([
      z.string(),
      z.array(z.number()),
      z.tuple([z.string(), z.number()]).nullable(),
    ]),
  ),
  /** Each product's other barcodes */
  links: z.array(z.tuple([z.number(), z.string()])),
});

type Week = z.infer<typeof weekSchema>;

interface ISavedNames {
  names: IManifest["names"];
  squares: Map<string, FileEntry | null>;
}

// Null also for a damaged file, so the names are then written anew.
async function readWeek(dir: string): Promise<Week | null> {
  try {
    return weekSchema.parse(
      JSON.parse(await readFile(join(dir, GROUPS), "utf8")),
    );
  } catch {
    return null;
  }
}

interface INamesInput {
  pool: pg.Pool;
  dir: string;
  now: Date;
}

async function saveNames(
  { pool, dir }: INamesInput,
  ids: number[],
  older: (string | undefined)[],
) {
  return ids.length === 0
    ? null
    : saveWithChanges(dir, await namesFile(pool, ids), older);
}

async function writeWeek(
  input: INamesInput,
  groups: INameGroups,
  older: IManifest[],
): Promise<ISavedNames> {
  const { pool, dir, now } = input;
  const squares = new Map<string, FileEntry | null>();

  for (const [square, ids] of groups.squares) {
    squares.set(
      square,
      await saveNames(
        input,
        ids,
        older.map((manifest) => manifest.squares[square]?.names?.[0]),
      ),
    );
  }

  const shared = await saveWithChanges(
    dir,
    await namesFile(pool, groups.shared),
    older.map(({ names }) => names.shared[0]),
  );

  const week: Week = {
    writtenAt: now.toISOString(),
    shared: groups.shared,
    squares: [...groups.squares].map(([square, ids]) => [
      square,
      ids,
      squares.get(square) ?? null,
    ]),
    links: [...(await otherBarcodes(pool))],
  };
  await replaceFile(join(dir, GROUPS), JSON.stringify(week));

  return {
    names: { writtenAt: now.toISOString(), shared, recent: null },
    squares,
  };
}

/** A new set of names once a week, and in between one small file with the products that came since. */
export async function saveAllNames(
  input: INamesInput,
  soldIn: Map<string, Int32Array>,
  last: IManifest | null,
  older: IManifest[],
): Promise<ISavedNames> {
  const { pool, dir, now } = input;
  const week = last && (await readWeek(dir));

  if (
    !last ||
    week?.writtenAt !== last.names.writtenAt ||
    now.getTime() - Date.parse(week.writtenAt) >= WEEK_MS
  ) {
    return writeWeek(input, groupNames(soldIn), older);
  }

  const files = new Map(week.squares.map(([square, , file]) => [square, file]));
  const recent = new Set([
    ...missingNames(soldIn, {
      shared: week.shared,
      squares: new Map(week.squares.map(([square, ids]) => [square, ids])),
    }),
    ...relinked(await otherBarcodes(pool), new Map(week.links), soldIn),
  ]);

  return {
    names: { ...last.names, recent: await saveNames(input, [...recent], []) },
    squares: new Map(
      [...soldIn.keys()].map((square) => [square, files.get(square) ?? null]),
    ),
  };
}
